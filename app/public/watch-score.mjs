// Watch details use the phone scorecard's fields. Null means the golfer skipped it.
export const watchSteps = par => ['strokes', ...(par > 3 ? ['fairway'] : []), 'green', 'chips', 'putts', 'review'];
export const watchDraft = (score, par) => ({ strokes: score?.strokes?.[0] || par, fairway: score?.fairway ?? null, green: score?.green ?? null, chips: score?.chips ?? null, putts: score?.putts ?? null });
export function watchScore(action, previous = {}, par = 4) {
  if (!Number.isInteger(action.strokes) || action.strokes < 1 || action.strokes > 99) return null;
  if (action.skipped !== undefined && (!Array.isArray(action.skipped) || action.skipped.some(k => !['fairway','green','chips','putts','sand','pen'].includes(k)))) return null;
  action = { ...action, ...Object.fromEntries((action.skipped || []).map(k => [k, null])) };
  const out = { ...previous, strokes: [action.strokes, ...(previous.strokes?.slice(1) || [])] };
  for (const key of ['putts', 'chips', 'sand', 'pen']) if (Object.hasOwn(action, key)) {
    const n = action[key]; if (n !== null && (!Number.isInteger(n) || n < 0 || n > Math.min(10, action.strokes))) return null;
    out[key] = n;
  }
  for (const [key, choices] of [['fairway', ['hit','miss','left','right','short','long']], ['green', ['hit','miss','left','right','short','long']]]) if (Object.hasOwn(action,key)) {
    const value = action[key]; if (value !== null && !choices.includes(value)) return null;
    out[key] = key === 'fairway' && par === 3 ? null : value;
  }
  if ((out.putts || 0) + (out.chips || 0) + (out.sand || 0) + (out.pen || 0) > action.strokes) return null;
  return out;
}
export const scoreName = (n, par) => n === 1 ? 'Hole in one!' : n <= par - 3 ? 'Albatross!' : n === par - 2 ? 'Eagle!' : n === par - 1 ? 'Birdie!' : n === par ? 'Par' : n === par + 1 ? 'Bogey' : 'Double bogey+';
