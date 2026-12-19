# Working on Fairway Flow

## The rules that matter

1. **Never tell a golfer it is safe to hit.** Say what we can see and how old it is.
2. **Never blame a group for waiting.** Waiting time comes out before anyone is called slow. Only staff see who is slow.
3. **Coordinates stay on the phone.** The server gets a hole number and how far along it, to the nearest tenth.
4. **Other golfers are dots in one of three places on a hole.** No names, no tee times, no exact spot.
5. **It has to work with no signal, no location and no account.** Tapping at each tee is always enough.
6. **Do not claim what we have not proven.** No made-up customers, quotes or results on the site.

The tests check rules 2, 3 and 4. If one fails, fix the code and not the test.

## How to make a change

1. Make a branch from `main`.
2. Run `npm run demo` and try it as a golfer and as staff, on a phone-sized screen too.
3. Run `npm test`. If you touched the engine, also run `npm run backtest --prefix app` and compare the numbers.
4. Open a pull request. GitHub runs the tests and builds both phone apps.

## Style

- No build step and no framework to install. The browser files are what you edit.
- Colours and type are at the top of `app/public/app.css`. Use those names and don't add new colours in other files. Green is for actions, amber for waiting, clay for a problem, and everything else is white or grey-green.
- Gabarito is for titles, primary actions and numbers. DM Sans is for body text, labels and quiet controls. The shared app/website tokens are in `app/public/app.css`; see `docs/DESIGN.md`.
- Keep screens quiet: thin borders, one filled button per group of buttons, and no all-caps labels.
- Write for someone standing in the sun with one hand free: short words, big buttons, dark text.
- The logo rules are in [BRAND.md](BRAND.md).

## Change the public site

| To change | Edit |
| --- | --- |
| A page | `app/site/pages/`. The short codes like `{{i:clock}}` are listed at the top of `app/site/compose.mjs` |
| The menu or footer | `app/site/layout.html` |
| The tools page | `app/site/tools.mjs`. Only list things that work |
| A guide | Add it to `app/site/guides.mjs` and put the text in `app/site/pages/guides/` |
| What is new | `app/site/news.mjs`. Only list things that are built |

The tests check that every link goes somewhere.

## Add a course

1. Add its OpenStreetMap data and scorecard, then add it to the list in `app/scripts/make-maps.mjs` and run `npm run maps --prefix app`. Then run `node app/scripts/get-photos.mjs <course id>` for its aerial photo (US only).
2. Add its id to `COURSES` in `app/server.mjs`.
3. Set its target round time with the course. Do not guess.
