// Films are sent in parts when the browser asks for a part. iPhone Safari will not play a film without this, and other browsers can only
// jump to a chapter with it. Cloudflare's file server sends the whole film, so the Worker cuts out the part that was asked for.
export async function inParts(req, whole) {
  const res = await whole(), ask = req.headers.get('range');
  if (res.status === 206 || res.status !== 200 || !res.body) return res;
  const headers = new Headers(res.headers); headers.set('Accept-Ranges', 'bytes');
  if (!ask) return new Response(res.body, { status: 200, headers });
  const m = /^bytes=(\d*)-(\d*)$/.exec(ask.trim()), data = await res.arrayBuffer(), size = data.byteLength;
  let start, end;
  if (!m || (m[1] === '' && m[2] === '')) start = size;
  else if (m[1] === '') { start = Math.max(0, size - Number(m[2])); end = size - 1; }
  else { start = Number(m[1]); end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1); }
  if (start >= size || start > end) { headers.set('Content-Range', `bytes */${size}`); headers.delete('Content-Length'); return new Response(null, { status: 416, headers }); }
  headers.set('Content-Range', `bytes ${start}-${end}/${size}`); headers.set('Content-Length', String(end - start + 1));
  return new Response(data.slice(start, end + 1), { status: 206, headers });
}
