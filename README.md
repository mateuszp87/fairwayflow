# Fairway Flow

**Know your round. Keep the course flowing.**

Fairway Flow is a course-funded product concept with a golfer companion and a course operations console. It connects course maps, anonymous group context, illustrative finish ranges, golfer reports, staff-reviewed guidance and a round logbook.

Live site: https://fairway-flow-monad.ripethyme64.chatgpt.site

## Try the connected demo

- `/`: product introduction, golfer and course paths, interactive phone concept and four course walkthroughs.
- `/round.html?view=golfer`: join with `FLOW0830`, accept the simulated-session terms, report waiting or request help.
- `/round.html?view=course`: review that report, acknowledge it, log assistance, or close it. Pace nudges are suppressed for waits and uncertain context.
- `/round.html?view=logbook`: inspect and export the session history.
- `/round.html?view=settings`: validate 18 hole targets, set review assumptions and import a small anonymous CSV tee sheet.
- `/tracking-lab.html`: optional foreground device-location prototype. Coordinates stay in memory; no upload or background reliability claim.
- `/course-preview.html?course=sawgrass&hole=1`: retained 18-hole scroll walkthrough. `bandon`, `pinehurst` and `pebble` are also available.

The companion and console share a browser-local session and synchronize through storage events between tabs of the same browser. They do **not** synchronize across people or devices. Scenario controls model traffic, a gap, or stale tracking; they do not infer real golfer behavior. Forecasts are illustrative, not validated guarantees. No real staff member receives a report. No payments, automatic penalties or course benefits are issued by the connected demo.


## Run and verify

Static site; no application build required:

```sh
python3 -m http.server 3000 --directory dist
```

Open http://localhost:3000. Location access requires a secure context (localhost or HTTPS) and explicit user permission.

```sh
npm ci
npm test
npm run check
```

Never commit secrets or real golfer data.

## Production status

Implemented: the connected browser demo, maps/media, local state transitions, settings/import validation, suppression of inappropriate nudges, log export and a foreground location lab.

Not implemented: authenticated course accounts, a shared location/event backend, course-issued secure membership, provider booking integration, remote staff dispatch, reliable native background tracking, actual watch app, calibrated forecasts. A public demo code is not authentication.

See [product brief](docs/PRODUCT_BRIEF.md), [data contracts](docs/DATA_CONTRACTS.md), [architecture](docs/ARCHITECTURE.md), [delivery roadmap](docs/ROADMAP.md), [pilot plan](docs/PILOT_PLAN.md) and [contribution instructions](CONTRIBUTING.md). Media and map attribution remain in SOURCES.md.

## Deployment

`.openai/hosting.json` retains the existing Sites identity and serves `dist/`. GitHub is the review/source repository; a GitHub push alone does not deploy the Site. Push the exact source state to the hosting source repository, package its static assets, save that commit as a Site version and deploy it while preserving audience. Use feature branches and PRs for collaboration; designate one release owner.

## Round insights and pro-shop notifications

The connected demo now includes voluntary pressure/enjoyment feedback, self-reported waiting intervals, finish-by/closing-time comparison, opt-in preference matching for groups with spare capacity, and course-wide traffic/departure context. These do not change bookings or confer priority.

Pro-shop alerts use a configurable 1–30 minute modeled playing-delay threshold and the existing 1–15 minute persistence period. Choose Gap to review and advance five demo minutes with the default settings to generate an alert. Alerts deduplicate during an episode. Staff can acknowledge, record a marshal assignment, resolve or dismiss; actions enter the logbook. Waiting creates a traffic-review alert, and stale observations do not create new pace alerts. Late departures are shown separately.

Browser notifications require explicit permission and the course-console page running. The in-app queue works without permission. No background push, SMS, remote pro shop or actual marshal dispatch exists. Waiting timers use simulation minutes; forecasts and causes remain illustrative. Export includes feedback, wait intervals, preferences, alert evidence and policies; never real device coordinates.
