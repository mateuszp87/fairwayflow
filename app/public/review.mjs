// The review page: reported comments and rounds (hidden from friends until looked at), and our own posts in Activity's From us.
// Signed in with the ADMIN_CODE secret, kept only for this tab.
const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
let code = sessionStorage.getItem('ff-review') || '';
async function call(method, path, body) {
  const r = await fetch(path, { method, headers: { 'x-admin-code': code, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }), j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'That did not work.'); return j;
}
const when = ms => new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
async function show() {
  const [{ reports }, { news }] = await Promise.all([call('GET', '/api/admin/reports'), call('GET', '/api/admin/news')]), open = reports.filter(r => r.open), done = reports.filter(r => !r.open).slice(0, 30);
  $('#in').hidden = true; const out = $('#out'); out.hidden = false;
  out.innerHTML = `<h2>Waiting (${open.length})</h2>${open.length ? '' : '<p class="who">Nothing to look at.</p>'}${open.map(r => `<div class="card"><div class="who"><span class="tag">${r.cid ? 'Comment' : 'Round'}</span> by <b>${esc(r.writer?.name)}</b>, reported by ${esc(r.by?.name)} for <b>${esc(r.why)}</b>, ${when(r.at)}</div><div class="text">${esc(r.text)}</div>
    <div class="row">${r.cid ? `<button class="no" data-id="${r.id}" data-remove="1">Remove comment</button><button data-id="${r.id}">It's fine, show it again</button>` : `<button data-id="${r.id}">Done</button>`}</div></div>`).join('')}
    <h2>Recently done</h2>${done.map(r => `<div class="card done"><div class="who">${esc(r.writer?.name)}: ${esc(r.text) || '(removed)'} <span class="tag">${r.done}</span></div></div>`).join('') || '<p class="who">None yet.</p>'}
    <h2>From us</h2>${news.map(n => `<div class="card"><div class="who"><span class="tag">${n.kind}</span> ${when(n.at)}${n.ends ? `, ends ${when(n.ends)}` : ''}</div><div class="text"><b>${esc(n.title)}</b>\n${esc(n.body)}</div><button class="no" data-news="${esc(n.id)}">Delete</button></div>`).join('')}
    <form id="add" class="card"><h2 style="margin-top:0">New post</h2><label>Kind<select name="kind"><option value="feature">New in the app</option><option value="challenge">Challenge</option><option value="tip">Tip</option><option value="course">Course spotlight</option></select></label>
    <label>Title<input name="title" maxlength="80" required></label><label>Text<textarea name="body" maxlength="300" rows="3"></textarea></label>
    <label>For a challenge: holes to play<input name="holes" type="number" min="9" max="72" value="9"></label><label>For a challenge: ends on<input name="ends" type="date"></label><button class="go">Post it</button></form>`;
  out.querySelectorAll('[data-id]').forEach(b => (b.onclick = () => call('POST', '/api/admin/decide', { id: b.dataset.id, remove: !!b.dataset.remove }).then(show).catch(e => alertLine(e))));
  out.querySelectorAll('[data-news]').forEach(b => (b.onclick = () => call('DELETE', `/api/admin/news?id=${encodeURIComponent(b.dataset.news)}`).then(show).catch(e => alertLine(e))));
  $('#add').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target), ends = f.get('ends') ? Date.parse(`${f.get('ends')}T23:59:00`) : undefined; call('POST', '/api/admin/news', { item: { kind: f.get('kind'), title: f.get('title'), body: f.get('body'), holes: +f.get('holes'), ends } }).then(show).catch(e2 => alertLine(e2)); };
}
const alertLine = e => { const p = document.createElement('p'); p.className = 'bad'; p.textContent = e.message; $('#out').prepend(p); };
$('#in').onsubmit = e => { e.preventDefault(); code = $('#code').value; sessionStorage.setItem('ff-review', code); show().catch(err => { $('#err').textContent = err.message; }); };
if (code) show().catch(() => { sessionStorage.removeItem('ff-review'); code = ''; });
