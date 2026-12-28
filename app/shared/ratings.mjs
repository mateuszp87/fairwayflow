// Course Rating and Slope Rating from GolfCourseAPI, fetched a few courses a night and kept privately on our server.
// Their terms let us store what they return and use it inside our own app, never share it on, so the server hands out
// one course at a time to the app and has no way to list everything. Nothing here runs in the browser except `fillTees`.

const STATES = { alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT', delaware: 'DE', 'district of columbia': 'DC', florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO', montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT', virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY', 'puerto rico': 'PR' };
// "Springfield, Oregon" -> "OR"; "OR" stays "OR".
export const stateOf = region => { const last = String(region || '').split(',').pop().trim(); return STATES[last.toLowerCase()] || (/^[A-Z]{2}$/.test(last) ? last : null); };

const SKIP = new Set(['golf', 'club', 'course', 'courses', 'the', 'gc', 'cc', 'g', 'c', 'country', 'links', 'resort', 'and', 'at', 'of', 'tpc', 'combo', 'hole', 'holes', '9', '18', '27', '36', 'main', 'regulation', 'municipal', 'muni', 'public', 'state', 'park']);
export const words = s => String(s || '').toLowerCase().replace(/no\.?\s*(\d)/g, 'no$1').replace(/#\s*(\d)/g, 'no$1').split(/[^a-z0-9]+/).filter(w => w && !SKIP.has(w));
const km = (a, b) => { const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r; return Math.hypot(x, y) * 6371; };

// The search result that is this course, or null. A wrong course is worse than none, so every test must pass.
export function pickCourse(results, want) {
  const w = words(want.name), st = want.state || stateOf(want.region);
  let best = null;
  for (const c of results || []) {
    const name = `${c.club_name || ''} ${c.course_name || ''}`, theirs = words(name), hit = w.filter(x => theirs.includes(x)).length, at = c.location;
    if (!hit || hit < Math.min(2, w.length)) continue;
    const club = words(c.club_name), extra = words(c.course_name).filter(x => !club.includes(x) && !w.includes(x)); if (extra.length) continue; // another course at the same club: Sheep Ranch at Bandon Dunes, North at Torrey Pines
    if (st && at?.state && at.state !== st) continue;
    const d = want.lat != null && at?.latitude != null ? km({ lat: want.lat, lon: want.lon }, { lat: at.latitude, lon: at.longitude }) : null;
    if (d !== null && d > 4) continue;
    const score = hit * 10 - (d ?? 2);
    if (!best || score > best.score) best = { c, score };
  }
  return best?.c || null;
}

// Their course record, cut down to what the scorecard needs. A rating outside what the USGA uses is dropped, not shown.
export function teesFrom(course) {
  const out = new Map(), ok = (cr, sl, n) => (n <= 9 ? cr >= 25 && cr <= 42 : cr >= 50 && cr <= 82) && sl >= 55 && sl <= 155;
  const nine = (cr, sl) => (+cr >= 25 && +cr <= 42 && +sl >= 55 && +sl <= 155 ? [+cr, Math.round(+sl)] : null);
  // Men's lists first, so each tee's card is the men's card and the women's stroke index sits beside it. (Their lists come
  // women first; reading them in that order once swapped the two stroke indexes and gave a tee the women's par.)
  const lists = Object.entries(course?.tees || {}).sort(([a], [b]) => (a === 'male' ? -1 : b === 'male' ? 1 : 0));
  for (const [who, list] of lists) for (const t of list || []) {
    const name = String(t.tee_name || '').trim(); if (!name) continue;
    const key = name.toLowerCase(), row = out.get(key) || { name, yards: t.total_yards || null, par: t.par_total || null, holes: t.number_of_holes || null };
    const n = t.number_of_holes || 18, cr = +t.course_rating, sl = Math.round(+t.slope_rating), w = who === 'female' ? 'women' : 'men';
    if (ok(cr, sl, n)) row[w] = [cr, sl];
    // Kept for later: each nine's rating (9-hole handicaps), bogey rating, and the card hole by hole (par, yards, stroke index).
    const f = nine(t.front_course_rating, t.front_slope_rating), b = nine(t.back_course_rating, t.back_slope_rating);
    if (f || b) row.nines = { ...row.nines, [w]: [f, b] };
    if (+t.bogey_rating > 0) row.bogey = { ...row.bogey, [w]: +t.bogey_rating };
    const h = Array.isArray(t.holes) ? t.holes : [];
    if (h.length && h.length === (t.number_of_holes || h.length)) {
      const card = { par: h.map(x => +x.par || null), yards: h.map(x => +x.yardage || null), hcp: h.map(x => +x.handicap || null) };
      if (!row.card) row.card = card; else { if (card.hcp.join() !== row.card.hcp.join()) row.card.hcpWomen = card.hcp; if (card.par.join() !== row.card.par.join()) row.card.parWomen = card.par; }
    }
    row.yards ||= t.total_yards || null; out.set(key, row);
  }
  return [...out.values()].filter(t => t.men || t.women);
}

// Records saved before version 3 read the women's card first: for a tee rated for both, its stroke index and the women's
// were swapped. Put them right when sending them; the record itself is checked again and saved properly.
export function mend(tees, v) {
  if ((v || 0) >= 3) return tees;
  return (tees || []).map(t => (t.men && t.women && t.card?.hcpWomen ? { ...t, card: { ...t.card, hcp: t.card.hcpWomen, hcpWomen: t.card.hcp, mended: true } } : t));
}

// Put ratings on the course's own tees. Same name and within 2% of the yards, or, when the names differ, the one tee
// within 1% of the yards. Tees that already have a rating keep it.
const total = a => (a || []).reduce((x, y) => x + y, 0);
function matchTee(t, rated) {
  const yd = total(t.yards), near = r => r.yards && yd && Math.abs(r.yards - yd) <= yd * 0.02;
  let r = rated.find(r => r.name.toLowerCase() === t.name.toLowerCase() && (near(r) || !yd));
  if (!r) { const close = rated.filter(r => r.yards && yd && Math.abs(r.yards - yd) <= yd * 0.01); if (close.length === 1) r = close[0]; }
  return r || null;
}
export function fillTees(tees, rated) {
  let n = 0;
  for (const t of tees || []) {
    if (t.men && t.women) continue;
    const r = matchTee(t, rated); if (!r) continue;
    for (const who of ['men', 'women']) if (!t[who] && r[who]) { t[who] = r[who]; t.from = { ...(t.from || {}), [who]: 'GolfCourseAPI' }; n++; }
  }
  return n;
}

// Everything GolfCourseAPI knows, put on a course the app already has. A real scorecard the app has always wins; this only fills gaps:
// ratings (as above), each nine's rating, hole-by-hole yards where ours were spread out from a total, stroke index where there is none,
// and where the app had no scorecard at all, the tees and par from theirs. Returns how many things changed.
// A card only counts when it agrees with itself: its holes add up to the tee's own total (within 2%, or 1% for eighteen of
// eighteen), its pars add up to the tee's par when that is given, and a stroke index is each number once. One that doesn't is
// left out rather than shown wrong.
const perm = h => Array.isArray(h) && h.every(x => Number.isInteger(x)) && new Set(h).size === h.length && Math.min(...h) === 1 && Math.max(...h) === h.length;
export function sane(r, c) {
  const y = c.yards.reduce((a, b) => a + b, 0), p = c.par.reduce((a, b) => a + b, 0);
  if (r.yards && Math.abs(y - r.yards) > r.yards * (c.yards.length >= 18 ? 0.01 : 0.02) && Math.abs(y / 2 - r.yards) > r.yards * 0.02) return false;
  if (r.par && p !== r.par && p / 2 !== r.par) return false;
  if (c.hcp && !perm(c.hcp)) c.hcp = null;
  if (c.hcpWomen && !perm(c.hcpWomen)) c.hcpWomen = null;
  return true;
}
export function fillCourse(map, rated) {
  if (!map?.holes?.length || !rated?.length) return 0;
  // A GolfCourseAPI card that fits this course's holes. A nine-hole course whose card lists the nine twice (as many do, to make
  // eighteen) gets the nine once, its stroke index re-ranked 1 to 9, and each nine's own rating, which is the real nine-hole one.
  const n = map.holes.length, fit = r => {
    const c = r.card; if (!c?.yards?.length || !c.par?.length) return null; const ok = c.yards.every(y => y > 0 && y < 750) && c.par.every(p => p >= 3 && p <= 6) && sane(r, c);
    if (ok && c.yards.length === n && c.par.length === n) return { yards: c.yards.slice(), par: c.par.slice(), parW: c.parWomen?.length === n ? c.parWomen.slice() : null, hcp: c.hcp?.length === n ? c.hcp.slice() : null, hcpW: c.hcpWomen?.length === n ? c.hcpWomen.slice() : null, men: r.men || null, women: r.women || null };
    if (ok && n === 9 && c.yards.length === 18 && c.yards.slice(0, 9).join() === c.yards.slice(9).join() && c.par.slice(0, 9).join() === c.par.slice(9).join()) {
      const rank = h => (h?.length === 18 ? h.slice(0, 9).map(x => h.slice(0, 9).filter(y => y < x).length + 1) : null), nine = w => (r.nines?.[w]?.[0]?.[0] && r.nines[w][0][1] ? r.nines[w][0] : null);
      return { yards: c.yards.slice(0, 9), par: c.par.slice(0, 9), parW: c.parWomen?.length === 18 ? c.parWomen.slice(0, 9) : null, hcp: rank(c.hcp), hcpW: rank(c.hcpWomen), men: nine('men'), women: nine('women'), nineOfTwo: true };
    }
    return null;
  }, total = a => a.reduce((x, y) => x + y, 0), real = rated.map(r => ({ r, f: fit(r) })).filter(x => x.f);
  let changed = 0;
  // Tees we only measured off the map (no scorecard: "Forward", "Middle", "Back") give way to the course's real tees when the
  // API has its card: their real names, yards hole by hole, and official ratings. A measured tee never borrows a real tee's rating.
  // The same goes for a card from OpenGolfAPI, or one we copied off a club's printed card: GolfCourseAPI's card is the one its
  // official ratings were made with, so its yards, par and stroke index win. A card the course confirmed on its own screen, or
  // one the golfer typed in, is never replaced.
  const measured = !map.card && (map.tees || []).every(t => !t.from?.card), open = (map.card?.by === 'OpenGolfAPI' || map.card?.by === 'the club') && real.length > 0, was = map.tees || [];
  if (!map.tees?.length || (measured && real.length) || open) {
    const next = real.filter(x => x.f.men || x.f.women).sort((a, b) => total(b.f.yards) - total(a.f.yards)).slice(0, 12)
      .map(({ r, f }) => ({ name: r.name, yards: f.yards, ...(f.men ? { men: f.men } : {}), ...(f.women ? { women: f.women } : {}), ...(!f.nineOfTwo && r.nines ? { nines: r.nines } : {}), ...(!f.nineOfTwo && r.bogey ? { bogey: r.bogey } : {}), from: { card: 'GolfCourseAPI', ...(f.men ? { men: 'GolfCourseAPI' } : {}), ...(f.women ? { women: 'GolfCourseAPI' } : {}) } }));
    for (const t of next) { const c = was.find(w => String(w.name).toLowerCase() === String(t.name).toLowerCase())?.color; if (c) t.color = c; } // keep a tee colour the old card knew
    if (next.length) { map.tees = next; changed += next.length; if (open) map.card = { ...map.card, by: 'GolfCourseAPI' }; }
  }
  if (!(measured && !map.tees.some(t => t.from?.card))) { // ratings only ever land on real tees
    changed += fillTees(map.tees, rated);
    for (const t of map.tees) {
      const r = matchTee(t, rated); if (!r) continue; const f = fit(r);
      if (r.nines && !t.nines && !f?.nineOfTwo) { t.nines = r.nines; changed++; }
      if (r.bogey && !t.bogey && !f?.nineOfTwo) { t.bogey = r.bogey; changed++; }
      if ((t.about || !t.yards?.length) && f) { t.yards = f.yards.slice(); delete t.about; t.from = { ...(t.from || {}), card: 'GolfCourseAPI' }; changed++; }
    }
  }
  // Par and stroke index come from the longest tee rated for men, the women's index from a card that has one. A card mended
  // from an old record (its par may be the women's) is used for the index only.
  const good = f => f.hcp && new Set(f.hcp).size === n && f.hcp.every(h => h >= 1 && h <= n), byLen = (a, b) => total(b.f.yards) - total(a.f.yards);
  const pick = real.filter(x => x.r.men && !x.r.card?.mended && good(x.f)).sort(byLen)[0] || real.filter(x => !x.r.card?.mended && good(x.f)).sort(byLen)[0];
  const src = pick ? { ...pick.f, hcpW: pick.f.hcpW || real.map(x => x.f.hcpW).find(Boolean) || real.filter(x => x.r.women && !x.r.men && good(x.f)).map(x => x.f.hcp)[0] || null } : null;
  if (src) {
    const noCard = !map.card || map.card.by === 'GolfCourseAPI', noIndex = noCard || map.holes.every(h => !h.hcp);
    map.holes.forEach((h, i) => {
      if (noIndex) { h.hcp = src.hcp[i]; changed++; }
      if (src.hcpW && !h.hcpW) h.hcpW = src.hcpW[i];
      if (noCard && h.par !== src.par[i]) { h.par = src.par[i]; changed++; }
    });
    if (noCard && changed) map.cardFrom = 'GolfCourseAPI';
  }
  // Each tee's own par where it differs from the course's: men's on `par`, women's on `parW`. A women-only tee's card is the
  // women's card. A mended old record's par may be the women's, so it is left alone until it is pulled again.
  if (!map.card || map.card.by === 'GolfCourseAPI') for (const t of map.tees) {
    const r = rated.find(x => String(x.name).toLowerCase() === String(t.name).toLowerCase()); if (!r || r.card?.mended) continue; const f = fit(r); if (!f) continue;
    const base = map.holes.map(h => h.par), same = (a, b) => a.every((x, i) => x === b[i]);
    const men = r.men || !r.women ? f.par : null, women = r.women ? (r.men ? f.parW || f.par : f.par) : null;
    if (men && !same(men, base)) { t.par = men; changed++; } else delete t.par;
    if (women && !same(women, men || base)) { t.parW = women; changed++; } else delete t.parW;
  }
  return changed;
}

// One night's work: up to `budget` requests, most-wanted courses first. A course not found is tried again in 30 days.
// store: get/put/list over keys; get: fetch-like for their API (already signed). Stops at their daily limit.
// When the API says "too many at once" (429), and a wait is given, the run pauses as long as it asks (or 20 s) and carries on,
// up to 4 times, and never past `until`. Without a wait it stops at the first 429, as before.
// After every course the queue is saved and `step(used, [key, what])` is told, so a run that gets cut off loses nothing.
export async function nightly({ store, ask: ask0, budget = 30, now = Date.now(), wait = null, until = Infinity, clock = Date.now, step = null }) {
  const queue = (await store.get('queue')) || {}, done = []; let paused = 0;
  const ask = async u => { for (let n = 0; ; n++) { try { return await ask0(u); } catch (e) { const ms = Math.min(60000, e.after || 20000); if (e.status !== 429 || !wait || n >= 4 || clock() + ms > until) throw e; paused++; await wait(ms); } } };
  const order = Object.entries(queue).filter(([, q]) => !(q.retry > now)).sort((a, b) => (b[1].want || 0) - (a[1].want || 0) || (a[1].at || 0) - (b[1].at || 0));
  let used = 0;
  for (const [key, q] of order) {
    if (used + 2 > budget || clock() > until) break;
    try {
      // A course we've stored before is checked again by its id (one request), so a re-rated tee or a changed card comes through.
      // A new one is searched by its full name, then, if that finds nothing, by its name without "Golf Club" and the like,
      // which is how their list often spells it. Every check in pickCourse still has to pass, so a wrong course never gets in.
      let found = q.gca ? { id: q.gca } : null;
      if (!found) { used++; found = pickCourse((await ask(`/v1/search?search_query=${encodeURIComponent(q.query || q.name)}`)).courses, q); }
      const short = words(q.name).join(' ');
      if (!found && !q.query && short && short !== q.name.toLowerCase() && used + 2 <= budget) { used++; found = pickCourse((await ask(`/v1/search?search_query=${encodeURIComponent(short)}`)).courses, q); }
      if (!found) { queue[key] = { ...q, retry: now + 30 * 864e5, tries: (q.tries || 0) + 1 }; done.push([key, q.tries ? 'not found again' : 'not found']); await store.put('queue', queue); await step?.(used, done.at(-1)); continue; }
      used++; const c = (await ask(`/v1/courses/${found.id}`)); const course = c.course || c, tees = teesFrom(course);
      const l = course.location || {}; await store.put(`c:${key}`, { v: 3, at: now, id: found.id, name: `${course.club_name} / ${course.course_name}`, lat: l.latitude ?? null, lon: l.longitude ?? null, address: l.address || null, city: l.city || null, state: l.state || null, card: course.scorecard_url || null, tees });
      delete queue[key]; done.push([key, `${tees.length} rated tees${q.gca ? ', checked again' : ''}`]); await store.put('queue', queue); await step?.(used, done.at(-1));
    } catch (e) { if (e.status === 429) { await step?.(used, null); break; } if (e.status === 404 && q.gca) { delete queue[key]; done.push([key, 'gone from their list, kept ours']); await store.put('queue', queue); await step?.(used, done.at(-1)); continue; } queue[key] = { ...q, retry: now + 864e5 }; done.push([key, e.message]); await store.put('queue', queue); await step?.(used, done.at(-1)); }
  }
  await store.put('queue', queue);
  return { used, done, paused };
}

// Every US course, a few at a time: tops the queue up from the full course list (the same list the app searches),
// courses with holes already drawn first. A cursor walks the list once; courses already stored or queued are skipped.
// After the whole list it starts again 30 days later, for courses not found the first time, and stored courses due a fresh look.
const NOT_A_COURSE = /^#|\b(\d+(st|nd|rd|th)? tee|tee (red|white|blue|black|gold)|putting|practice|hole \d|mini(ature)? golf|disc golf|frisbee|footgolf|putt[- ]putt)\b|^driving range|driving range$|green$/i;
export async function feedQueue({ store, list, take, now = Date.now() }) {
  const queue = (await store.get('queue')) || {}, ready = Object.values(queue).filter(q => !(q.retry > now)).length; if (ready >= take) return { added: 0, at: (await store.get('cursor')) || 0 };
  let at = (await store.get('cursor')) || 0, added = 0; const lap = (await store.get('lap')) || 0;
  if (at >= list.length) { if (now - lap < 30 * 864e5) return { added: 0, at }; at = 0; }
  const order = list.filter(c => c?.id && c.name && !NOT_A_COURSE.test(c.name)).sort((a, b) => (b.holes > 0) - (a.holes > 0) || String(a.id).localeCompare(String(b.id)));
  while (added < take - ready && at < order.length) {
    const c = order[at++], k = keyOf(c); if (queue[k]) continue;
    const had = await store.get(`c:${k}`); if (had && !((now - (had.at || 0) > STALE || (had.v || 0) < 3) && had.id)) continue; // stored and fresh: nothing to do
    queue[k] = { id: c.id, name: c.name, region: c.region || '', state: stateOf(c.region), lat: c.lat, lon: c.lon, want: 0, at: now, ...(had ? { gca: had.id } : {}) }; added++;
  }
  if (at >= order.length) { at = list.length; await store.put('lap', now); }
  await store.put('queue', queue); await store.put('cursor', at); return { added, at };
}

// How long a stored course is trusted before it's checked again. Courses are re-rated and re-measured every few years
// and change tees more often than that, so every course is looked at again about every 90 days.
export const STALE = 90 * 864e5;

// The queue key for a course: its id in our app, or for the starter list a name and state.
export const keyOf = c => (c.id ? String(c.id) : `${words(c.name).join('-')}@${c.state}`).slice(0, 80);
