// Supabase owns email delivery, one-time-code verification and identity creation.
// Course membership is checked server-side on every authenticated request.
export const STAFF_ROLES = ['manager', 'shop', 'ranger', 'grounds', 'kitchen'];
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
export const staffEmail = value => String(value || '').trim().toLowerCase();
export function staffAuth({ url, key, fetcher = fetch } = {}) {
  if (!url || !key) return null;
  const base = new URL(url); if (base.protocol !== 'https:') throw Error('Staff auth requires HTTPS.');
  const emailOK = email => /^[^\s@,()"<>]{1,100}@[^\s@,()"<>]+\.[a-z]{2,}$/i.test(email) && email.length <= 180;
  async function call(path, method = 'GET', data) {
    let response;
    try { response = await fetcher(new URL(path, base), { method, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, ...(data ? { body: JSON.stringify(data) } : {}), signal: AbortSignal.timeout(10000) }); }
    catch { fail(503, 'Email sign-in is unavailable. Please try again shortly.'); }
    const out = await response.json().catch(() => null);
    return { ok: response.ok, status: response.status, out };
  }
  const query = (field, value) => `/rest/v1/course_staff?${new URLSearchParams({ [field]: `eq.${value}`, select: '*' })}`;
  async function rows(field, value) { const r = await call(query(field, value)); if (!r.ok || !Array.isArray(r.out)) fail(503, 'Course access could not be checked. Try again shortly.'); return r.out; }
  async function member(id) { const [m] = await rows('user_id', id); return m?.active && STAFF_ROLES.includes(m.role) ? m : null; }
  return {
    member,
    async request(value) {
      const email = staffEmail(value); if (!emailOK(email)) fail(400, 'Enter a valid work email address.');
      const [m] = await rows('email', email);
      if (m?.active) { const r = await call('/auth/v1/otp', 'POST', { email, create_user: false }); if (!r.ok) fail(503, 'The code could not be sent. Try again shortly.'); }
      return { sent: true, message: 'If this email has a course invitation, a sign-in code is on its way.' };
    },
    async verify(value, token) {
      const email = staffEmail(value); if (!emailOK(email) || !/^\d{6,8}$/.test(String(token))) fail(400, 'Enter the code from your email.');
      const r = await call('/auth/v1/verify', 'POST', { email, token: String(token), type: 'email' });
      if (!r.ok || !r.out?.user?.id) fail(401, 'That code is invalid or expired. Request a new one.');
      const m = await member(r.out.user.id); if (!m || m.email !== email) fail(403, 'No active course invitation. Ask your manager for access.');
      return m;
    },
    async list(course) { return (await rows('course_id', course)).map(({ user_id, email, role, active }) => ({ id: user_id, email, role, active })); },
    async invite(course, value, role, by) {
      const email = staffEmail(value); if (!emailOK(email) || !STAFF_ROLES.includes(role)) fail(400, 'Choose a valid email and staff role.');
      const [old] = await rows('email', email); if (old && old.course_id !== course) fail(409, 'This email already belongs to another course. Contact Fairway Flow.');
      if (old?.active) fail(409, 'That staff member already has access. Remove their access before changing their role.');
      let id = old?.user_id;
      if (!id) { const r = await call('/auth/v1/invite', 'POST', { email }); if (!r.ok || !r.out?.id) fail(503, 'Invitation could not be created. Contact Fairway Flow if this email already has an account.'); id = r.out.id; }
      const row = { user_id: id, email, course_id: course, role, active: true, invited_by: by };
      const r = await call(old ? query('user_id', id) : '/rest/v1/course_staff', old ? 'PATCH' : 'POST', row);
      if (!r.ok) fail(503, 'Access could not be saved. Please try again.');
      return { invited: true };
    },
    async revoke(course, id, self) {
      if (id === self) fail(400, 'Ask another manager to remove your own access.');
      const m = await member(id); if (!m || m.course_id !== course) fail(404, 'Staff member not found.');
      const r = await call(query('user_id', id), 'PATCH', { active: false }); if (!r.ok) fail(503, 'Access could not be removed. Try again.'); return { removed: true };
    },
  };
}
