// What the Clubhouse can say for sure: the club's listed hours, when a group reaches the turn, and sunset.
// Anything we cannot read with certainty says nothing rather than guessing.

const DAY = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const TIME = /^([01]?\d|2[0-4]):([0-5]\d)$/;
const mins = s => { const m = TIME.exec(s); if (!m) return null; const v = +m[1] * 60 + +m[2]; return v <= 1440 ? v : null; };

// "Mo-Fr 08:00-17:00; Sa,Su 07:00-19:00" -> seven lists of [open, close] minutes, Sunday first.
// Only plain weekly hours are read. Months, holidays, sunrise, comments and overnight hours return null.
export function parseHours(s) {
  const text = String(s ?? '').trim(); if (!text || text.length > 160) return null;
  if (text === '24/7') return DAY.map(() => [[0, 1440]]);
  const week = DAY.map(() => []), seen = DAY.map(() => false);
  for (const raw of text.split(';')) {
    const rule = raw.trim(); if (!rule) continue;
    const m = /^(?:([A-Za-z,\- ]+?)\s+)?((?:\d{1,2}:\d{2}-\d{1,2}:\d{2})(?:\s*,\s*\d{1,2}:\d{2}-\d{1,2}:\d{2})*|off|closed)$/.exec(rule); if (!m) return null;
    let days = DAY.map((_, i) => i);
    if (m[1]) {
      days = [];
      for (const part of m[1].replace(/\s+/g, '').split(',')) {
        const r = /^(Mo|Tu|We|Th|Fr|Sa|Su)(?:-(Mo|Tu|We|Th|Fr|Sa|Su))?$/.exec(part); if (!r) return null;
        const a = DAY.indexOf(r[1]), b = r[2] ? DAY.indexOf(r[2]) : a; for (let i = a; ; i = (i + 1) % 7) { days.push(i); if (i === b) break; }
      }
    }
    let spans = [];
    if (m[2] !== 'off' && m[2] !== 'closed') {
      for (const x of m[2].split(',')) { const [a, b] = x.trim().split('-').map(mins); if (a === null || b === null || b <= a) return null; spans.push([a, b]); }
      spans = spans.sort((x, y) => x[0] - y[0]); if (spans.some((x, i) => i && x[0] < spans[i - 1][1])) return null;
    }
    for (const d of days) { week[d] = spans; seen[d] = true; } // a later rule replaces an earlier one for the same day
  }
  return seen.some(Boolean) ? week : null;
}

// The day of the week and minute of the day at the course.
export const localNow = (now, tz) => {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz || undefined, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now)), get = k => f.find(p => p.type === k)?.value;
  return { day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday')), min: +get('hour') * 60 + +get('minute') };
};
export const clockOf = m => { const h = Math.floor(m / 60) % 24, mm = m % 60, ap = h < 12 ? 'AM' : 'PM', h12 = h % 12 || 12; return m === 1440 ? 'midnight' : m === 720 ? 'noon' : `${h12}${mm ? `:${String(mm).padStart(2, '0')}` : ''} ${ap}`; };

// Open or closed right now, by the listed hours. null when the hours can't be read.
export function hoursAt(s, now, tz) {
  const week = parseHours(s); if (!week) return null;
  const { day, min } = localNow(now, tz), today = week[day];
  if (today.length === 1 && today[0][0] === 0 && today[0][1] === 1440) return { open: true, allDay: true, said: 'Open all day' };
  const inside = today.find(([a, b]) => min >= a && min < b);
  if (inside) { const left = inside[1] - min; return { open: true, until: inside[1], left, soon: left <= 30, said: left <= 30 ? `Closes at ${clockOf(inside[1])}` : `Open until ${clockOf(inside[1])}` }; }
  const later = today.find(([a]) => a > min), ended = [...today].reverse().find(([, b]) => b <= min);
  if (later) return { open: false, opens: later[0], said: `Opens at ${clockOf(later[0])}` };
  if (ended) return { open: false, ended: ended[1], said: `Listed hours ended at ${clockOf(ended[1])}` };
  return { open: false, said: 'Closed today, by its listed hours' };
}

// The turn: the 10th hole of an 18-hole round (or the 1st, for a round that starts on 10). It shows while the golfer is
// on the three holes before it, and only when the round's own estimate says when they get there.
export function turnFor({ order, hole, rest, now }) {
  if (!Array.isArray(order) || order.length !== 18) return null;
  const at = order.indexOf(hole), turn = order[9], when = rest?.get?.(turn)?.at; if (at < 6 || at > 8 || !when || when <= now) return null;
  return { hole: turn, at: when };
}

// The time the sun sets on a date at a place (NOAA's short method, good to a minute or two).
export function sunset(lat, lon, d = new Date()) {
  const r = Math.PI / 180, day = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5), g = (2 * Math.PI / 365) * (day - 1);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g)), dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g);
  const c = (Math.cos(90.833 * r) / (Math.cos(lat * r) * Math.cos(dec))) - Math.tan(lat * r) * Math.tan(dec); if (Math.abs(c) > 1) return null;
  const m = 720 - 4 * (lon - Math.acos(c) / r) - eq, out = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); out.setUTCMinutes(m); return out;
}
// The middle of a course map, in degrees.
export const middleOf = map => { const o = map?.origin; return o ? { lat: o.lat - (map.h / 2 - o.pad) / o.my, lon: o.lon + (map.w / 2 - o.pad) / o.mx } : null; };
