// Finds the map of any course: where it is comes from the list kept with the app, and its holes come from OpenStreetMap.
import { loadCourse } from '../shared/osm.mjs';
import { findCard, withCard } from '../shared/scorecard.mjs';
import { unpack } from '../shared/courses.mjs';

const AGENT = 'FairwayFlow/1.0 (https://playfairwayflow.com)'; // the open map asks apps to say who they are
export const findAnywhere = (readList, get = fetch) => {
  let list = null;
  return async (id, hint = {}) => {
    const [base, which] = id.split('_'); list ||= Promise.resolve(readList()).then(unpack).then(all => new Map(all.map(c => [c.id, c]))); const known = (await list.catch(() => { list = null; return new Map(); })).get(base), b = known ? known.bounds : hint.bounds;
    if (!b || ![b.s, b.n, b.w, b.e].every(Number.isFinite)) throw new Error('none');
    const ask = (url, o = {}) => get(url, { ...o, headers: { ...o.headers, 'User-Agent': AGENT } });
    const map = await loadCourse({ id, name: known?.name || String(hint.name || 'Golf course').slice(0, 80), region: known?.region || String(hint.region || '').slice(0, 80), bounds: b, ...(which ? { which: +which } : {}) }, { get: ask });
    const card = await findCard(map, { get: ask }).catch(() => null); return card ? withCard(map, card.card, { id: card.id }) : map; // the course still opens without its card
  };
};
