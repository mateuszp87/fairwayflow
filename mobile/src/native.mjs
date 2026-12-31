// What the phone apps do that a web page cannot. Runs before the golfer app, which looks for FF_NATIVE.
import { CapacitorHttp, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { PushNotifications } from '@capacitor/push-notifications';
import { Capacitor } from '@capacitor/core';

const Geo = registerPlugin('BackgroundGeolocation');
let tokenAsk = null;

globalThis.FF_NATIVE = {
  // Keeps working with the phone locked. Same shape as the browser version: returns a function that stops it.
  watch(onPlace, onError) {
    let id = null, stopped = false;
    (async () => {
      // Android shows a notification while location is on, so people always know. It needs permission to do that.
      await LocalNotifications.requestPermissions().catch(() => {});
      const made = await Geo.addWatcher({ backgroundTitle: 'Fairway Flow is checking you in', backgroundMessage: 'Location is on for this round. Open the app to turn it off.', requestPermissions: true, stale: false, distanceFilter: 10 },
        (place, error) => { if (stopped) return; if (error) onError({ code: error.code === 'NOT_AUTHORIZED' ? 1 : 2 }); else if (place) onPlace(place); });
      if (stopped) Geo.removeWatcher({ id: made }); else id = made;
    })().catch(() => onError({ code: 2 }));
    return () => { stopped = true; if (id) Geo.removeWatcher({ id }); };
  },
  // Opens this app's own page in the phone's Settings, for when location or alerts are turned off.
  settings() { return Geo.openSettings().catch(() => {}); },
  // Asks once for alerts and returns this iPhone's push address for the course, or null. Android waits for Google's push setup.
  pushToken() {
    if (Capacitor.getPlatform() !== 'ios') return Promise.resolve(null);
    return (tokenAsk ||= (async () => {
      const p = await PushNotifications.requestPermissions().catch(() => null); if (p?.receive !== 'granted') return null;
      return new Promise(done => { let ok, bad; const stop = () => { ok?.remove(); bad?.remove(); }; (async () => { ok = await PushNotifications.addListener('registration', t => { stop(); done(t.value); }); bad = await PushNotifications.addListener('registrationError', () => { stop(); done(null); }); await PushNotifications.register(); })().catch(() => done(null)); setTimeout(() => done(null), 15_000); });
    })().then(t => { if (!t) tokenAsk = null; return t; }));
  },
  // A tap you can feel: a light one for a saved score, a happy one for a birdie or better.
  buzz(kind) { (kind === 'win' ? Haptics.notification({ type: NotificationType.Success }) : Haptics.impact({ style: ImpactStyle.Light })).catch(() => {}); },
  // Waits, messages and food, when the app is in a pocket.
  notify({ title, text }) { LocalNotifications.schedule({ notifications: [{ id: Date.now() % 2147483647, title, body: text }] }).catch(() => {}); },
  async send(url, headers, data) {
    const res = await CapacitorHttp.post({ url, headers, data, connectTimeout: 10_000, readTimeout: 15_000 });
    return { ok: res.status >= 200 && res.status < 300, out: typeof res.data === 'object' && res.data ? res.data : {} };
  },
};

// Phone and Apple Watch. The watch works on its own from the course pack; what it records while this
// phone is asleep waits in a queue on the phone until the app opens, then the newest edit of each hole wins.
if (Capacitor.getPlatform() === 'ios') {
  const Watch = registerPlugin('WatchCompanion');
  let receiveCommand = null; const waiting = new Set();
  Watch.addListener('command', async event => {
    let accepted = false;
    try { accepted = !!(receiveCommand && await receiveCommand(event.action)); } catch { /* not saved */ }
    Watch.reply({ id: event.id, accepted }).catch(() => {});
  }).catch(() => {});
  Watch.addListener('queued', () => waiting.forEach(f => f())).catch(() => {});
  globalThis.FF_NATIVE.companion = {
    publish(snapshot) { Watch.publish({ snapshot: { ...snapshot, updatedAt: Date.now() } }).catch(() => {}); },
    listen(handler) { receiveCommand = handler; return () => { if (receiveCommand === handler) receiveCommand = null; }; },
    course(pack) { Watch.course({ pack }).catch(() => {}); },
    library(packs) { Watch.library({ packs }).catch(() => {}); },
    ground(pack) { Watch.ground({ pack }).catch(() => {}); },
    startWatch() { Watch.startWatch().catch(() => {}); },
    async pending() { const out = await Watch.pending().catch(() => null); return Array.isArray(out?.items) ? out.items : []; },
    ack(ids) { return Watch.ack({ ids }); },
    queued(f) { waiting.add(f); return () => waiting.delete(f); },
  };
}
