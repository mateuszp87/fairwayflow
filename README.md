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

The primary product no longer requires blockchain. Existing rewards contracts and experiments are retained under their original paths for source history; they are outside the new primary workflow.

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

The retained Solidity experiment has compiler/local-chain development dependencies. They are not required to serve the website. Never commit secrets or real golfer data.

## Production status

Implemented: the connected browser demo, maps/media, local state transitions, settings/import validation, suppression of inappropriate nudges, log export and a foreground location lab.

Not implemented: authenticated course accounts, a shared location/event backend, course-issued secure membership, provider booking integration, remote staff dispatch, reliable native background tracking, actual watch app, calibrated forecasts, paid express commitments or real reward eligibility. A public demo code is not authentication.

See [product brief](docs/PRODUCT_BRIEF.md), [data contracts](docs/DATA_CONTRACTS.md), [architecture](docs/ARCHITECTURE.md), [delivery roadmap](docs/ROADMAP.md), [pilot plan](docs/PILOT_PLAN.md) and [contribution instructions](CONTRIBUTING.md). Media and map attribution remain in SOURCES.md.

## Deployment

`.openai/hosting.json` retains the existing Sites identity and serves `dist/`. GitHub is the review/source repository; a GitHub push alone does not deploy the Site. Push the exact source state to the hosting source repository, package its static assets, save that commit as a Site version and deploy it while preserving audience. Use feature branches and PRs for collaboration; designate one release owner.
