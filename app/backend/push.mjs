// Push notifications to the iPhone app through Apple (APNs), for course messages and alerts while the phone is in a pocket.
// Off until the Apple key is set: APNS_KEY_P8 (the .p8 file's text), APNS_KEY_ID, APPLE_TEAM_ID. APNS_TOPIC defaults to the app's bundle id.
// `post(url, headers, body)` sends one request over HTTP/2, which Apple requires. The Worker and the Node server each pass their own.

// The alert switches golfers can turn off in the app. Weather and safety from the course match none of these, so they always arrive.
export const MUTES = [['wait', /^(wait|open)$/], ['clear', /^clear$/], ['hidden', /^hidden/], ['behind', /^behind$/], ['slow', /^(ahead|over)$/], ['tee', /^tee$/], ['food', /^(food|course-food-)/], ['course-pace', /^course-pace-/], ['course-note', /^course-note-/]];
export const muted = (kind, off = []) => MUTES.some(([k, re]) => off.includes(k) && re.test(kind));

const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const text64 = s => b64url(new TextEncoder().encode(s));
const der = pem => Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), c => c.charCodeAt(0));

export function apns({ keyP8, keyId, teamId, topic = 'com.fairwayflow.app', sandbox = false, post, now = () => Date.now(), log = () => {} }) {
  if (!keyP8 || !keyId || !teamId || !post) return null;
  let key = null, jwt = null, made = 0;
  // Apple wants a fresh token at most once every 20 minutes and refuses one older than an hour.
  const token = async () => {
    if (jwt && now() - made < 40 * 60_000) return jwt;
    key ||= await crypto.subtle.importKey('pkcs8', der(keyP8), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const head = text64(JSON.stringify({ alg: 'ES256', kid: keyId })), claims = text64(JSON.stringify({ iss: teamId, iat: Math.floor(now() / 1000) }));
    const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${head}.${claims}`));
    jwt = `${head}.${claims}.${b64url(sig)}`; made = now(); return jwt;
  };
  const host = sandbox ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com';
  // Returns 'sent', 'gone' (the phone no longer takes them, so forget the token) or 'failed'.
  return async (device, { title, text, urgent = false, id }) => {
    if (!/^[0-9a-f]{32,200}$/i.test(device)) return 'gone';
    try {
      const res = await post(`${host}/3/device/${device}`, {
        authorization: `bearer ${await token()}`, 'apns-topic': topic, 'apns-push-type': 'alert', 'apns-priority': '10', 'apns-expiration': String(Math.floor(now() / 1000) + 30 * 60), ...(id ? { 'apns-collapse-id': String(id).slice(0, 60) } : {}),
      }, JSON.stringify({ aps: { alert: { title, body: text }, sound: 'default', ...(urgent ? { 'interruption-level': 'time-sensitive' } : {}) } }));
      if (res.status === 200) return 'sent';
      const why = String((await res.json?.().catch(() => null))?.reason || '');
      if (res.status === 410 || why === 'BadDeviceToken' || why === 'DeviceTokenNotForTopic') return 'gone';
      log(new Error(`APNs ${res.status} ${why}`)); return 'failed';
    } catch (e) { log(e); return 'failed'; }
  };
}
