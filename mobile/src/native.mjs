// What the phone apps do that a web page cannot. Runs before the golfer app, which looks for FF_NATIVE.
import { CapacitorHttp, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

const Geo = registerPlugin('BackgroundGeolocation');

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
  // A tap you can feel: a light one for a saved score, a happy one for a birdie or better.
  buzz(kind) { (kind === 'win' ? Haptics.notification({ type: NotificationType.Success }) : Haptics.impact({ style: ImpactStyle.Light })).catch(() => {}); },
  // Waits, messages and food, when the app is in a pocket.
  notify({ title, text }) { LocalNotifications.schedule({ notifications: [{ id: Date.now() % 2147483647, title, body: text }] }).catch(() => {}); },
  async send(url, headers, data) {
    const res = await CapacitorHttp.post({ url, headers, data, connectTimeout: 10_000, readTimeout: 15_000 });
    return { ok: res.status >= 200 && res.status < 300, out: typeof res.data === 'object' && res.data ? res.data : {} };
  },
};
