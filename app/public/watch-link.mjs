// Optional local companion link: the iPhone app's Apple Watch bridge, or the website's watch preview.
import { useEffect, useRef } from './vendor/preact.js';
export function WatchLink({ companion, snapshot, command, pack = null }) {
  const current = useRef(command), latest = useRef(snapshot), opened = useRef(null); current.current = command; latest.current = snapshot;
  useEffect(() => companion.listen(action => current.current(action)), [companion]);
  useEffect(() => { companion.publish(snapshot); }, [companion, JSON.stringify(snapshot)]);
  useEffect(() => { const timer = setInterval(() => companion.publish(latest.current), 10000); return () => clearInterval(timer); }, [companion]);
  // The course goes to the watch once, and again only when something on it changes (a pin, the tees).
  const packed = pack ? JSON.stringify(pack) : null;
  useEffect(() => { if (packed && companion.course) companion.course(pack); }, [companion, packed]);
  // Starting a round on the phone opens the watch app, the way Apple's golf workout does it.
  useEffect(() => { if (snapshot.active && !snapshot.finished && companion.startWatch && opened.current !== snapshot.roundId) { opened.current = snapshot.roundId; companion.startWatch(); } }, [companion, snapshot.active, snapshot.finished, snapshot.roundId]);
  return null;
}
export function companionLink() {
  let value = null, latest = null, handler = null, connected = true; const listeners = new Set();
  const notify = () => listeners.forEach(f => f());
  return { get snapshot() { return value; }, get connected() { return connected; },
    publish(snapshot) { latest = snapshot; if (connected) { value = { ...snapshot, updatedAt: Date.now() }; notify(); } },
    listen(f) { handler = f; return () => { if (handler === f) handler = null; }; },
    subscribe(f) { listeners.add(f); return () => listeners.delete(f); },
    connect(on) { connected = on; if (on && latest) value = { ...latest, updatedAt: Date.now() }; notify(); },
    command(action) { if (!connected || !handler) return false; return handler(action); },
  };
}
