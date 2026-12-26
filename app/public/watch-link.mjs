// Optional local companion link. It is only mounted by the watch preview.
import { useEffect, useRef } from './vendor/preact.js';
export function WatchLink({ companion, snapshot, command }) {
  const current = useRef(command), latest = useRef(snapshot); current.current = command; latest.current = snapshot;
  useEffect(() => companion.listen(action => current.current(action)), [companion]);
  useEffect(() => { companion.publish(snapshot); }, [companion, JSON.stringify(snapshot)]);
  useEffect(() => { const timer = setInterval(() => companion.publish(latest.current), 10000); return () => clearInterval(timer); }, [companion]);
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
