# Shared data contracts

`session-model.js` is the pure browser-demo state machine. `session-app.js` renders it; DOM code must not invent separate staff/golfer state.

Session v1: course ID; simulation minutes; joined/ended flags; normal/queue/gap/stale scenario; 18 target minutes (integers 5–30); review grace 1–15; planned interval 6–20; in-app response-notice preference; anonymous groups; incidents; messages; ordered log; sequence ID.

Group: unique ID, tee time as minute-of-day, players 1–4. ID 8 is the 08:30 companion group. CSV `tee_time,players` supports 1–24 unique times and must include 08:30. No customer identity.

Incident: ID, group, kind (wait/help/incorrect/gap), status (open/acknowledged/resolved/dismissed), simulation time, title, evidence/detail. Staff actions: acknowledge, assistance, reviewed nudge, resolve, dismiss. Repeat review of a closed incident is rejected. Nudge blocked on waiting, disputed or stale context. All decisions enter the log; relevant decisions produce companion messages.

Observation in production (proposed): server ID, course/session/group ID, observed/received timestamps, source, coordinates, reported accuracy and confidence state. Never substitute an estimated position for an observed one. Coordinate retention/access policy needs partner agreement and server enforcement. No such observation service exists in the demo.

Future APIs (not deployed): session membership; consent lifecycle; observation ingestion; server-generated incident events; staff review; notification delivery; restricted exports. Use server-assigned IDs, role authorization, idempotency and server ordering. Local demo state must not become authoritative staff approval or financial authorization.

Store: `fairway-flow-connected-v1`; localStorage when available, in-memory fallback on failure. Storage events synchronize browser tabs, not devices. Course selection/reset starts a new local session. Exports label data browser-local-demo. Last write wins between tabs; production requires transactional conflict handling.

## Round insights release

Optional v1 fields migrate on load: feedback (feeling, 1–5 enjoyment, bounded note); waiting intervals (hole, start/end demo minute); preferences (quick/steady/relaxed, opt-in, nullable finish-by minute); alert threshold; closing time; pro-shop alerts and episode tracking. The existing version/key is retained.

Phone preferences never override course capacity, move reservations or change price. Matching requires both opt-ins, same preference and fewer than four players in the listed group. Finish planning compares the sample forecast with the earlier of personal deadline/course closing. It withholds a verdict on stale context and makes no daylight guarantee.

Threshold alerts require modeled play delay at or above the selected threshold for the persistence period. Departure delay is excluded; stale, scheduled, complete and ended observations cannot raise new alerts. Queue/active-wait context raises traffic review rather than fault attribution. One alert per active episode, with acknowledge/dispatch/resolve/dismiss lifecycle; dispatch requires a call sign and is only a local record. Recovery re-arms a future episode. Reviewed nudges are blocked during reported waiting.

Try: join, record comfort feedback, start waiting, advance five minutes, stop waiting, save a finish-by limit, inspect matching, select Gap to review, advance five minutes, acknowledge/assign/resolve the pro-shop alert. Browser notification permission is optional; no real remote dispatch occurs.
