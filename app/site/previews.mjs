// Captured product screens are present in the HTML, before any preview code runs.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const directory=new URL('../public/previews/',import.meta.url),cache=new Map(),versions=new Map();
const thumb=key=>{if(!cache.has(key))cache.set(key,`url('data:image/webp;base64,${fs.readFileSync(new URL(`${key}.thumb.webp`,directory)).toString('base64')}')`);return cache.get(key);};
const image=key=>{if(!versions.has(key))versions.set(key,createHash('sha256').update(fs.readFileSync(new URL(`${key}.webp`,directory))).digest('hex').slice(0,10));return `/previews/${key}.webp?v=${versions.get(key)}`;};
export const previewCover=key=>`<picture class="preview-cover" aria-hidden="true" style="--preview-thumb:${thumb(key)};--preview-thumb-small:${thumb(key+'-small')}"><source media="(max-width:700px)" srcset="${image(key+'-small')}"><img src="${image(key)}" alt="" loading="lazy" decoding="async"></picture>`;

export function addPreviewCovers(html,route) {
  html=html.replace(/<div\b([^>]*\bdata-live="([^"]+)"[^>]*)>\s*<\/div>/g,(_,attrs,kind)=>{
    const role=attrs.match(/data-only="([^"]+)"/)?.[1],key=kind==='golfer'?'golfer':kind!=='role'?'staff':({live:route==='/'?'course':'pro-shop',ranger:'ranger',grounds:'grounds',food:'kitchen',reports:'reports'}[role]||'course');
    return `<div${attrs} data-preview="${key}">${previewCover(key)}</div>`;
  });
  return html.replace(/(<div\b[^>]*class="[^"]*\bphone\b[^"]*"[^>]*>)(\s*<img\b[^>]*src="(\/(?:film\/(?:app|corner)\.webp|photos\/screens\/[^"/]+\.webp))"[^>]*>)/g,(_,open,img,src)=>{
    const key='still-'+src.split('/').at(-1).replace('.webp','');
    return `${open}<span class="product-still-under" aria-hidden="true" style="background-image:${thumb(key)}"></span>${img}`;
  });
}
