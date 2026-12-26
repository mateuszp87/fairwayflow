# Course Rating and Slope Rating from GolfCourseAPI

The scorecard shows each tee's Course Rating and Slope Rating. They come from, in order:

1. The course scorecard we already match against the map (OpenGolfAPI), when it has them.
2. **GolfCourseAPI**, for tees the card has none for. Fetched by our server a few courses a night and kept privately.
3. What a golfer typed in from the paper card (kept on their phone).

## How it runs

- **Nightly job.** Cloudflare runs `scheduled` in `app/backend/worker.mjs` at 3:17 am Pacific (`triggers` in `wrangler.jsonc`). It wakes the `Ratings` room, which fetches the most-wanted courses in its queue: a search and a course lookup each, two requests per course.
- **Queue.** Starts with `app/backend/popular.json` (Pine Ridge first, then well-known US courses). Any course a golfer opens that has unrated tees joins the queue, and courses opened more often go first. A course that can't be found is tried again in 30 days.
- **Matching.** `pickCourse` in `app/shared/ratings.mjs` refuses anything that might be the wrong course: another course at the same club (Sheep Ranch at Bandon Dunes, North at Torrey Pines), the wrong state, or more than 4 km away. `fillTees` only puts a rating on one of the course's own tees with the same name and yards within 2%, or, if the names differ, the one tee within 1% of the yards. Old tee sets are left unrated rather than given someone else's numbers.
- **The app** asks `/api/ratings` for one course when it opens a course with unrated tees, waits at most 2.5 seconds, and keeps the answer for 30 days.

## Their terms

GolfCourseAPI lets us cache and store what it returns and use it inside our own app, but not share, redistribute or publish it, including through our own API. So:

- The ratings are stored only on our server (a Durable Object), never in this public repo.
- `/api/ratings` returns one course at a time, for a course id the app sends. There is no list or bulk download.

## Setup (owner only)

1. Cloudflare dashboard → Workers & Pages → **fairwayflow** → Settings → Variables and Secrets → Add. Type **Secret**, name `GOLFCOURSEAPI_KEY`, value: the key from golfcourseapi.com.
2. Optional: a plain variable `GCA_DAILY`, the most requests a night. Leave it unset on the free plan (we use 30 of the 35 a day). On the $9.99 Pro plan (10,000 a day) set it to `9000`.
3. Nothing runs until the next deploy, which happens when this work is pushed to GitHub.

Without the secret the nightly job does nothing, and the app works as before.

## First test (22 Dec 2026)

Pine Ridge: all 7 current tees (One to Four) rated for men, and 4 for women, with names matching the club's card and yards within about 20. Pebble Beach, Spyglass Hill, TPC Harding Park, Chambers Bay and Bandon Dunes: every tee rated. The free plan's daily limit stopped the test after those.
