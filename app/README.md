# Fairway Flow app

The public site, the golfer app and the course log in, all from one small server.

## Try it

```sh
cd app
npm run demo
```

- Public site: http://localhost:8080
- Golfer: http://localhost:8080/play?c=bandon&k=DEMO
- Course: http://localhost:8080/manage?c=bandon (staff code: `demo`)

Open the golfer and the course side by side. The demo runs a made-up morning at 20 times normal speed and saves nothing.

## Run it for real

```sh
STAFF_CODE=pick-something-long npm start
```

1. Open `/manage`, sign in, and paste the day's tee times under **Tee sheet**.
2. Print the sign with the QR code. The code changes every day.
3. Golfers scan it and tap once at each tee.
4. Turn on food orders or a good pace thank-you under **Settings** if you want them. Both start off.

| Setting | What it does |
| --- | --- |
| `TRUST_PROXY=1` | Set this if the server sits behind a proxy that adds `X-Forwarded-For` |
| `STAFF_CODE` | What staff type to sign in. If you leave it out, the server makes one up and prints it. |
| `PORT` | Defaults to 8080 |
| `DATA_DIR` | Where the day is saved. Defaults to `app/data` |
| `APP_ORIGINS` | Only change this if the phone apps use a different address scheme |
| `INSECURE_COOKIES=1` | Only for testing on `http://`. Real use needs `https://`, and phone location will not work without it. |

### Put only the public site online

The public site can run on any free static host, with the demo working inside the page. Nobody can log in on that copy, because there is no server behind it.

```sh
npm run site
```

That writes it to `app/out`. `BASE=/folder/` sets the folder it will live in. `CONTACT_EMAIL=you@example.com` turns on the request forms, which open an email to that address, so it will be public. `.github/workflows/site.yml` does all of this for GitHub Pages, with hello@playfairwayflow.com unless a repository variable called CONTACT_EMAIL says otherwise. Cloudflare Email Routing forwards that address to an inbox.

### Put everything online

The site, the golfer app, the course log in and the live backend run together on Cloudflare. `wrangler.jsonc` in the main folder describes it. The free plan is enough for testing and a first course, and it does not go to sleep.

1. In Cloudflare, open **Workers & Pages**, press **Create**, choose **Import a repository**, and pick this repo. Keep the settings it finds (deploy command `npx wrangler deploy`).
2. When it is up, open **Settings, Variables and Secrets** and add a secret called `STAFF_CODE` with at least 8 characters. That is your course log in. Until it is there, nobody can log in as staff.
3. It is live at an address ending in `workers.dev`. Every push to the branch updates it.
4. When you are happy, add `playfairwayflow.com` under **Domains & Routes** and switch off GitHub Pages.

Try it on your own computer first with `npm run live` from the main folder (put `STAFF_CODE=something-long` in a file called `.dev.vars`).

Any other computer works too: the `Dockerfile` runs the same backend with `server.mjs`, saves to `DATA_DIR`, and needs one copy running all day. Behind a proxy, set `TRUST_PROXY=1`.

### How the backend is put together

| File | Job |
| --- | --- |
| `backend/backend.mjs` | All of the live part: joining, check-ins, friends, staff actions, live updates. It does not know where it runs |
| `backend/worker.mjs` | Runs it on Cloudflare, with one small room per course that remembers its day |
| `server.mjs` | Runs it on any computer and saves to files |
| `backend/find-map.mjs`, `clean-map.mjs` | Fetches the map of any course, and checks maps that come from a phone |

- **Any course.** A course opens the first time somebody needs it. If it has no tee times posted, a group starts by itself and invites friends with a link. If staff post tee times, golfers need the day's code.
- **Logins.** Passes are signed, so nothing about who is logged in is saved and a restart signs nobody out. A golfer's pass opens one group, on one course, for one day.
- **Privacy.** Names only go to the phones in the same group. Positions, names and invite codes are deleted when the day ends.

Messages from the contact forms are saved with the data, under `contacts`. Nothing emails you yet.

## How it works

Golfers mostly send one thing: "our group reached the tee of hole N." If location is on, the phone also sends how far along the hole it is, to the nearest tenth. `shared/engine.mjs` works out the rest.

- **Waits.** A group cannot tee off until the group ahead is clear, and cannot putt out until they leave the green.
- **Finish times.** The rest of the round is played out 80 times with small random delays, because small delays pile up into queues. The screen shows a range, not one time.
- **Who is slow.** Time spent waiting is taken out first. Staff are only sent to a group after three or more check-ins show the delay is its own.
- **Quiet groups.** They are estimated from the groups around them, marked as estimates, and put on the staff to-do list.

### Privacy

Phone location never leaves the phone. The phone works out the hole and sends that, plus how far along it, to the nearest tenth. That detail is used for a few minutes and deleted at the end of the day. People without the day's code only see how busy each hole is, never tee times or groups.

### How accurate is it?

`npm run backtest` plays 60 made-up days and compares each forecast with what happened. The made-up golfers follow the same blocking rules as the engine, so **treat this as a best case until it is tested on a real course**.

## Known limits

- A web page cannot follow a phone that is locked or in a pocket, so location check-in there only works while the page is open. The phone apps in `../mobile` are built to fix that. Tapping at each tee always works.
- Hole targets come from par and a course-wide target. Each course should set its own.
- There is one shared staff code. There are no separate staff accounts yet.
- 18-hole rounds starting on hole 1 only. No shotgun starts or 9-hole rounds yet.
- Bandon Dunes, Pebble Beach, Pinehurst and TPC Sawgrass are map examples. None of them is a partner.

## Files

| File | What it does |
| --- | --- |
| `server.mjs` | Pages, live updates, saving, log in |
| `shared/engine.mjs` | All the traffic logic. No screens and no network in here |
| `shared/sim.mjs`, `shared/demo.mjs` | The made-up golfers |
| `public/golfer.mjs`, `public/manage.mjs` | The two apps |
| `public/ui.mjs` | The map, the course line and the live connection |
| `public/day.mjs` | A pretend day inside a web page, with no server. Different every time, with six situations |
| `public/map.mjs` | The course map both apps share |
| `public/round.mjs` | Scores, clubs, yardages and past rounds, all kept on the phone |
| `shared/osm.mjs` | Finds a course and turns its OpenStreetMap data into a playable map |
| `shared/walk.mjs` | How pretend golfers really move down a hole |
| `scripts/add-course.mjs` | Saves one course into the app, so it opens at once |
| `site/` | Public pages. `layout.html` holds the menu and footer |
| `scripts/build-static.mjs` | Makes the copy of the public site for a static host |

## Tests

```sh
npm test
```

The photos in `public/photos/real` and the silent loops in `public/film` are free stock from Unsplash and Pexels, listed in `SOURCES.md`. They show real courses that are not customers, and the footer says so. Swap them for a test course as soon as there is one. The screens in `public/photos/screens` are plain screenshots of the golfer app. The rounds and scores in them are made up.

Course maps are from OpenStreetMap contributors (ODbL). The photo under the map comes from `shared/aerial.mjs`. Any course in the lower 48 states gets USDA survey photos (NAIP, public domain) through Microsoft's Planetary Computer, with softer US Geological Survey tiles showing first. Both are free and need no key, but neither promises to stay up, so for a paying course put a paid map (Google, Mapbox or Esri) in `PAID` at the top of that file. That also covers the rest of the world. Where there is no photo, the app draws the course.

The course search uses `public/courses-us.json`, a list of 13,445 named US courses from OpenStreetMap made on December 16, 2026 (8,443 have nine or more holes drawn). `scripts/get-courses.mjs` makes it again. Anything not in the list goes to an online search. When a course has no holes drawn, `public/draw.mjs` lets a golfer mark them on the photo. That map stays on their phone.

Pine Ridge's photos are saved in `public/photos/air` so the demo opens at once. They are from the Oregon Statewide Imagery Program, 2022, one-foot detail. `scripts/get-aerials.mjs` downloads them again, and `scripts/get-photos.mjs` makes the small pictures in the course list (both need ImageMagick). Hanken Grotesk and Archivo are under the SIL Open Font License. Icons are from Lucide (ISC). Preact, htm and qrcode-generator are in `public/vendor`.

## Public-site inquiry capture

CONTACT_EMAIL is a visible fallback email, not a form-delivery mechanism. A static build only displays request forms when CONTACT_ENDPOINT is set to a deployed HTTPS URL ending in /api/contact. The Cloudflare live build uses its own /api/contact automatically.

1. Deploy the existing Worker with Durable Object storage and an owner STAFF_CODE. Its public contact endpoint stores inquiries and returns a receipt. Only the owner can read the inbox.
2. For email notifications, configure MAIL_TO with verified Email Routing recipients and optionally MAIL_FROM. Worker delivery is kept alive with waitUntil; stored inquiries remain the source of truth if email fails.
3. If retaining GitHub Pages, set repository Actions variable CONTACT_ENDPOINT to the Worker's HTTPS /api/contact URL. Do not place keys or staff codes in this public variable. Allowed cross-origin contact submissions are limited to playfairwayflow.com and www.playfairwayflow.com; they grant no staff API access.
4. Rebuild Pages, submit a consenting test inquiry, and verify its receipt in the owner inbox and configured mailbox. No production inquiry was sent during this change.

If no backend address is configured, the site shows the fallback email and demo links instead of an apparently working form. The current editing connection cannot read or change repository Actions variables (GitHub returns 403), so activation requires the repository owner or deployment operator.

The public Pages workflow now defaults CONTACT_ENDPOINT to `https://monad-good.palusinskimateusz1.workers.dev/api/contact`, supplied by the owner. A repository variable can override it. This is a public API address, not a secret. Email delivery still uses the Worker’s configured MAIL_TO recipients.
