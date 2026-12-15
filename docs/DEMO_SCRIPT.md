# Connected demo walkthrough

1. Open the product home and explain the golfer companion and course console. Group traffic and forecasts are simulated.
2. Open round.html?view=golfer, join with FLOW0830 and accept the demo terms.
3. Report waiting ahead. Switch to the course console and acknowledge the report.
4. Return to the companion and inspect the course response.
5. Resolve the incident in the console, then inspect/export the logbook.
6. Try gap and stale scenarios. Waiting and stale context suppress catch-up nudges.
7. Review local targets/import in settings. End the demo round.
8. Optionally open tracking-lab.html for an explicit-consent foreground device test. Coordinates stay in page memory.

Demo state synchronizes same-browser tabs only. Shared backend, authentication, booking integration, real staff delivery and reliable background tracking require pilot work. Do not present the demo as a live course service.

## Round insights release

Optional v1 fields migrate on load: feedback (feeling, 1–5 enjoyment, bounded note); waiting intervals (hole, start/end demo minute); preferences (quick/steady/relaxed, opt-in, nullable finish-by minute); alert threshold; closing time; pro-shop alerts and episode tracking. The existing version/key is retained.

Phone preferences never override course capacity, move reservations or change price. Matching requires both opt-ins, same preference and fewer than four players in the listed group. Finish planning compares the sample forecast with the earlier of personal deadline/course closing. It withholds a verdict on stale context and makes no daylight guarantee.

Threshold alerts require modeled play delay at or above the selected threshold for the persistence period. Departure delay is excluded; stale, scheduled, complete and ended observations cannot raise new alerts. Queue/active-wait context raises traffic review rather than fault attribution. One alert per active episode, with acknowledge/dispatch/resolve/dismiss lifecycle; dispatch requires a call sign and is only a local record. Recovery re-arms a future episode. Reviewed nudges are blocked during reported waiting.

Try: join, record comfort feedback, start waiting, advance five minutes, stop waiting, save a finish-by limit, inspect matching, select Gap to review, advance five minutes, acknowledge/assign/resolve the pro-shop alert. Browser notification permission is optional; no real remote dispatch occurs.
