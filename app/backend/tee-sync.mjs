// Provider adapters send only slot metadata. Names, contact details and payment data never enter this contract.
import { setTeeSheet } from '../shared/engine.mjs';
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const id = v => typeof v === 'string' && /^[\w.-]{1,100}$/.test(v);
export function syncConnections(value = '') {
  if (!value) return [];
  let list; try { list = typeof value === 'string' ? JSON.parse(value) : value; } catch { fail(503, 'Tee-sheet connection configuration is invalid.'); }
  if (!Array.isArray(list) || list.length > 100 || list.some(x => !x || typeof x.course !== 'string' || !/^[\w-]{1,40}$/.test(x.course) || !id(x.provider) || typeof x.token !== 'string' || !/^[\w-]{32,128}$/.test(x.token)) || new Set(list.map(x => x.course)).size !== list.length) fail(503, 'Tee-sheet connection configuration is invalid.');
  return list;
}
export function validateSync(input, date, zoneDate, holes = 18) {
  if (!input || !id(input.eventId) || !id(input.provider) || input.date !== date || !Array.isArray(input.slots) || !input.slots.length || input.slots.length > 160) fail(400, 'Send an event ID, provider, current course date and 1–160 slots.');
  const seen = new Set();
  const slots = input.slots.map(x => {
    if (!x || !id(x.id) || seen.has(x.id) || !Number.isSafeInteger(x.version) || x.version < 1 || !['booked', 'open', 'cancelled'].includes(x.status) || !Number.isSafeInteger(x.tee) || zoneDate(x.tee) !== date || x.tee % 60000 || !Number.isInteger(x.start) || x.start < 1 || x.start > holes || ![9,18].includes(x.holes) || x.holes > holes || !Number.isInteger(x.size) || (x.status === 'booked' ? x.size < 1 || x.size > 6 : x.size !== 0)) fail(400, 'Invalid slot. Check ID, version, status, local date, size and starting hole.');
    seen.add(x.id);
    return { id:x.id, version:x.version, status:x.status, tee:x.tee, size:x.size, start:x.start, holes:x.holes };
  });
  return { eventId:input.eventId, provider:input.provider, date, slots };
}
export function mergeSync(previous, event, now) {
  const state = previous?.date === event.date ? structuredClone(previous) : { date:event.date, provider:event.provider, slots:[], receipts:[] };
  if (state.provider !== event.provider) fail(409, 'A different provider owns this tee sheet.');
  if (state.receipts.includes(event.eventId)) return { state, duplicate:true, applied:0, ignored:0 };
  const slots = new Map(state.slots.map(s => [s.id,s])); let applied=0, ignored=0;
  for (const slot of event.slots) {
    const old = slots.get(slot.id);
    if (old && slot.version === old.version) {
      const { receivedAt, ...fields } = old;
      if (JSON.stringify(slot) !== JSON.stringify(fields)) fail(409, 'A slot version was reused with different data.');
    }
    if (old && slot.version <= old.version) { ignored++; continue; }
    slots.set(slot.id,{...slot,receivedAt:now}); applied++;
  }
  if ([...slots.values()].filter(s=>s.status==='booked').length>160)fail(400,'More than 160 booked slots for one day.');
  if (slots.size > 320) fail(400, 'Too many slots for one course day.');
  state.slots=[...slots.values()].sort((a,b)=>a.tee-b.tee || a.start-b.start || a.id.localeCompare(b.id));
  state.receipts=[...state.receipts,event.eventId].slice(-500);state.lastReceivedAt=now;
  if(new TextEncoder().encode(JSON.stringify(state)).length>110000)fail(400,'Booking state is too large for one operating day.');
  return { state, duplicate:false, applied, ignored };
}
// Stable external slot IDs keep the group and its scores when booking time or size changes.
// A cancellation cannot erase a round that has started; staff get a review marker instead.
const review=(g,slot)=>{if(g.bookingReviewedVersion===slot.version){delete g.bookingReview;return;}g.bookingReview='Booking changed after play began';g.bookingReviewVersion=slot.version;};
export function projectSync(day, state) {
  if (!state || state.date !== day.date) return day;
  const next=structuredClone(day);
  for (const slot of state.slots) {
    const ref=`${state.provider}:${slot.id}`;let g=next.groups.find(g=>g.bookingRef===ref);
    if (slot.status !== 'booked') {
      if (g?.checks.length || g?.finished) review(g,slot);
      else if(g) next.groups=next.groups.filter(x=>x!==g);
      continue;
    }
    if (g) {
      if (g.checks.length || g.finished) { if(g.tee!==slot.tee || (g.start||1)!==slot.start || (g.n||18)!==slot.holes || g.size!==slot.size) review(g,slot); }
      else { g.tee=slot.tee;g.size=slot.size;delete g.start;delete g.n;if(slot.start>1)g.start=slot.start;if(slot.holes===9)g.n=9;delete g.bookingReview; }
    } else {
      const matches=next.groups.filter(g=>!g.bookingRef && g.tee===slot.tee && (g.start||1)===slot.start);
      if(matches.length){if(matches.length!==1 || matches[0].checks.length || matches[0].joined)fail(409,'An existing group needs review before linking this slot.');g=matches[0];g.bookingRef=ref;g.size=slot.size;delete g.n;if(slot.holes===9)g.n=9;continue;}
      const scratch={...next,groups:[]};setTeeSheet(scratch,[slot]);
      next.nextId=scratch.nextId;next.groups.push({...scratch.groups[0],bookingRef:ref});
    }
  }
  next.groups.sort((a,b)=>a.tee-b.tee||a.id-b.id);return next;
}
export function syncSummary(state, now=Date.now()) {
  return state ? { provider:state.provider,date:state.date,lastReceivedAt:state.lastReceivedAt,stale:now-state.lastReceivedAt>15*60000,slots:state.slots.map(({id,receivedAt,...s})=>s) } : null;
}
