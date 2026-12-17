// The front page's "how it works": one pretend morning played twice, on two plain drawings. Nothing heavy runs here. The morning was worked out beforehand by
// scripts/make-morning.mjs, so this only draws dots, and any moment can be shown straight away.
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, LONG = 1560, TOP = 70, TALL = 690; // the course turned on its side, trimmed to the holes
const at = (x, y) => [y - 40, 810 - x - TOP], COLOR = { wood: '#1f3a27', fairway: '#4b8052', tee: '#629765', green: '#8cc07f', sand: '#d9cda4', water: '#3f7489' };
const hours = m => { const h = Math.floor(m / 60), r = Math.round(m % 60); return r === 60 ? `${h + 1}h 0m` : `${h}h ${r}m`; };

export async function startSplit(root) {
  const get = f => fetch(new URL(f, import.meta.url)).then(r => r.json()), $ = q => root.querySelector(q), [map, day] = await Promise.all([get('maps/pine-ridge.json'), get('morning.json')]), sides = [...root.querySelectorAll('[data-morning]')].map(el => ({ el, run: day[el.dataset.morning], c: el.querySelector('canvas'), lost: el.querySelector('[data-lost]'), round: el.querySelector('[data-round]'), note: el.querySelector('.sentnote') }));
  const last = day.a.f.length - 1, range = $('input[type=range]'), clock = $('[data-clock]'), play = $('[data-split-play]'), chart = $('.splitchart svg'), head = $('.splithead'), say = new Intl.DateTimeFormat('en-US', { timeZone: map.tz, hour: 'numeric', minute: '2-digit' }), start = Date.UTC(2026, 5, 13, 16, 0); // the pretend morning starts at 9
  let t = 0, going = false, near = false, then = 0, land = null, size = [0, 0, 1];
  const index = sides.map(s => s.run.f.map(f => new Map(f.map(g => [g[0], g]))));

  // The course is drawn once, and copied under the dots.
  const ground = (w, h, ratio) => {
    const c = document.createElement('canvas'), g = c.getContext('2d'), k = w / LONG; c.width = w * ratio; c.height = h * ratio; g.scale(k * ratio, k * ratio);
    const shape = p => { g.beginPath(); p.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](...at(q[0], q[1]))); g.closePath(); };
    g.fillStyle = '#1b3323'; for (const a of map.areas) if (a.k === 'wood') { shape(a.p); g.fill(); } g.fillStyle = '#213f2b'; for (const p of map.trees) { g.beginPath(); g.arc(...at(p[0], p[1]), 8, 0, 7); g.fill(); }
    g.lineJoin = g.lineCap = 'round'; for (const h of map.holes) { g.beginPath(); h.path.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](...at(...q))); g.strokeStyle = '#2d5537'; g.lineWidth = 46; g.stroke(); }
    for (const kind of ['water', 'fairway', 'tee', 'sand', 'green']) { g.fillStyle = COLOR[kind]; for (const a of map.areas) if (a.k === kind) { shape(a.p); g.fill(); } }
    return c;
  };
  const fit = () => { const w = Math.round(sides[0].c.clientWidth), h = Math.round((w * TALL) / LONG), ratio = Math.min(2, devicePixelRatio || 1); if (!w || w === size[0] && ratio === size[2]) return; size = [w, h, ratio]; land = ground(w, h, ratio); for (const s of sides) { s.c.width = w * ratio; s.c.height = h * ratio; s.g = s.c.getContext('2d'); } draw(); };
  const draw = () => {
    if (!land) return; const i = Math.min(last, Math.floor(t)), f = t - i, [w, , ratio] = size, k = w / LONG, big = Math.max(4.6, Math.min(7, w / 105));
    sides.forEach((s, n) => {
      const g = s.g, now = s.run.f[i], soon = index[n][Math.min(last, i + 1)]; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, s.c.width, s.c.height); g.drawImage(land, 0, 0); g.setTransform(ratio, 0, 0, ratio, 0, 0); let tag = null;
      for (const a of [...now].sort((p, q) => p[3] - q[3])) { const b = soon.get(a[0]) || a, [x, y] = at(a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f).map(v => v * k), slow = a[3] === 2, r = slow ? big * 1.25 : big; if (a[3] === 1) { g.beginPath(); g.arc(x, y, r + 4.5, 0, 7); g.fillStyle = '#ffc04552'; g.fill(); } g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = slow ? '#ff6b4a' : a[3] ? '#ffc045' : '#fff'; g.fill(); g.lineWidth = 1.6; g.strokeStyle = '#12241a'; g.stroke(); if (a[0] === day.slow) tag = [x, y, slow]; }
      if (tag) { const text = tag[2] ? 'Slow group' : 'Caught up'; g.font = `650 ${w < 460 ? 12 : 13.5}px "Hanken Grotesk",sans-serif`; const tw = g.measureText(text).width + 16, x = Math.max(4, Math.min(w - tw - 4, tag[0] - tw / 2)), y = tag[1] < 44 ? tag[1] + 14 : tag[1] - 36; g.beginPath(); g.roundRect(x, y, tw, 23, 6); g.fillStyle = tag[2] ? '#ff6b4a' : '#fff'; g.fill(); g.fillStyle = '#12241a'; g.textBaseline = 'middle'; g.fillText(text, x + 8, y + 12); }
      const [lost, , round] = s.run.w[i], next = s.run.w[Math.min(last, i + 1)], put = (el, text) => { if (el.textContent !== text) el.textContent = text; }; put(s.lost, hours(lost + (next[0] - lost) * f)); put(s.round, hours(round)); if (s.note) s.note.classList.toggle('on', t >= day.sent && t < day.sent + 46);
    });
    const time = say.format(start + t * day.step * 1000); if (clock.textContent !== time) clock.textContent = time; if (document.activeElement !== range || going) range.value = t; range.setAttribute('aria-valuetext', time); head.style.left = `${(t / last) * 100}%`; chart.style.setProperty('--at', t / last);
  };
  // How much waiting has piled up, both ways. This is also the bar you drag.
  const most = Math.max(day.a.w[last][0], 1), line = run => run.w.map((v, i) => `${((i / last) * 1000).toFixed(1)} ${(96 - (v[0] / most) * 88).toFixed(1)}`); const A = line(day.a), B = line(day.b);
  chart.innerHTML = `<path class="gap" d="M${A.join('L')}L${[...B].reverse().join('L')}Z"/><path class="la" d="M${A.join('L')}"/><path class="lb" d="M${B.join('L')}"/>`; $('.splitmark').style.left = `${(day.sent / last) * 100}%`; range.max = last;
  const set = on => { going = on; play.setAttribute('aria-label', on ? 'Pause' : t >= last ? 'Play again' : 'Play'); play.classList.toggle('stopped', !on); if (on) { then = performance.now(); requestAnimationFrame(tick); } };
  const tick = now => { if (!going || !near) return; t = Math.min(last, t + Math.max(0, Math.min(0.1, (now - then) / 1000)) * (last / 30)); then = now; draw(); t >= last ? set(false) : requestAnimationFrame(tick); };
  play.addEventListener('click', () => { if (!going && t >= last) t = 0; set(!going); }); range.addEventListener('input', () => { set(false); t = +range.value; draw(); });
  if (calm) t = last; new ResizeObserver(fit).observe(root); fit(); set(false); let first = true;
  new IntersectionObserver(([e]) => { near = e.isIntersecting; if (near && first && !calm) { first = false; set(true); } else if (near && going) { then = performance.now(); requestAnimationFrame(tick); } }, { threshold: 0.3 }).observe($('.splitmaps'));
}

// What faster rounds could be worth. Only the visitor's own numbers, and only tee times they could really sell.
export function startWorth(box) {
  const inputs = [...box.querySelectorAll('input')], out = k => box.querySelector(`[data-out=${k}]`), money = n => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
  const work = () => { const v = Object.fromEntries(inputs.map(i => [i.name, +i.value])), extra = Math.floor(v.faster / v.apart + 1e-9), day = extra * 4 * v.fee; for (const i of inputs) { i.parentElement.querySelector('output').textContent = i.name === 'fee' ? money(v.fee) : `${v[i.name]}${i.dataset.unit ? ` ${i.dataset.unit}` : ''}`; i.style.setProperty('--fill', `${((i.value - i.min) / (i.max - i.min)) * 100}%`); }
    out('times').textContent = extra; out('label').textContent = extra === 1 ? 'more tee time before dark' : 'more tee times before dark'; out('day').textContent = money(day); out('year').textContent = money(day * v.days); out('why').textContent = extra ? `Your last tee time can go out ${extra * v.apart} minutes later and still finish in daylight. That is ${extra * 4} more golfers on a day you can fill it.` : `${v.faster} minutes is not enough for one more tee time when they are ${v.apart} minutes apart. Golfers still get home sooner.`; };
  inputs.forEach(i => i.addEventListener('input', work)); work();
}
