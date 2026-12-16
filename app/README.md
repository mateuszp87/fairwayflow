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

That writes it to `app/out`. `BASE=/folder/` sets the folder it will live in. `CONTACT_EMAIL=you@example.com` turns on the request forms, which open an email to that address, so it will be public. `.github/workflows/site.yml` does all of this for GitHub Pages once Pages is switched on.

### The full app

It needs a host that runs one Node process all day and keeps files on disk. The `Dockerfile` in the main folder has everything. Run one copy only, because the live day is held in memory.

Messages from the contact forms are saved in `DATA_DIR/contacts.jsonl`. Nothing emails you yet, so check that file.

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

The photos in `public/photos/real` and the silent loops in `public/film` are free stock from Unsplash and Pexels, listed in `SOURCES.md`. They show real courses that are not customers, and the footer says so. Swap them for a test course as soon as there is one. The screens in `public/photos/screens` are plain screenshots of the golfer app in demo mode.

Course maps are from OpenStreetMap contributors (ODbL). The photo under the map comes from `shared/aerial.mjs`. Any course in the lower 48 states gets USDA survey photos (NAIP, public domain) through Microsoft's Planetary Computer, with softer US Geological Survey tiles showing first. Both are free and need no key, but neither promises to stay up, so for a paying course put a paid map (Google, Mapbox or Esri) in `PAID` at the top of that file. That also covers the rest of the world. Where there is no photo, the app draws the course.

The course search uses `public/courses-us.json`, a list of 13,445 named US courses from OpenStreetMap made on December 16, 2026 (8,443 have nine or more holes drawn). `scripts/get-courses.mjs` makes it again. Anything not in the list goes to an online search. When a course has no holes drawn, `public/draw.mjs` lets a golfer mark them on the photo. That map stays on their phone.

Pine Ridge's photos are saved in `public/photos/air` so the demo opens at once. They are from the Oregon Statewide Imagery Program, 2022, one-foot detail. `scripts/get-aerials.mjs` downloads them again, and `scripts/get-photos.mjs` makes the small pictures in the course list (both need ImageMagick). Hanken Grotesk and Archivo are under the SIL Open Font License. Icons are from Lucide (ISC). Preact, htm and qrcode-generator are in `public/vendor`.
