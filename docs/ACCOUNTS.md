# Golfer accounts, backups and friends

Signing in is optional for golfers. Without an account the app works the same and nothing leaves the phone.
With one, rounds are backed up and golfers can add friends by an 8-character friend code.

## What it does

- **Sign in** with Apple or Google, from Settings or from the "Golf with friends" card on You.
- **Backup.** Every round on the phone and every round in the account end up in both places. Rounds deleted on the phone stay deleted. It backs up a few seconds after a round is saved, and from "Back up now".
- **Friends.** Your code goes to a friend, who types it in, and you say yes or no. Friends see your name, your Fairway Flow handicap and your recent rounds (score, course, day). Each of the two can be turned off. A new code can be made at any time; the old one stops working.
- **Delete account** removes everything on the server straight away and takes the golfer off every friend's list. Rounds on the phone stay.

## What the server keeps

A random id, a SHA-256 of the id Apple or Google gives us (never an email), the chosen name and username, the rounds,
a summary friends can see, the friend code, the friend lists, and sign-in sessions (only their SHA-256; they last 180 days).

It lives in one Durable Object, `Golfers` (`app/backend/golfers.mjs`, wired in `app/backend/worker.mjs`).
The Node server uses the same code and keeps it in `app/data/golfers/`; the demo server keeps it in memory and has
test accounts with no Apple or Google (`GOLFER_DEV=1` does the same elsewhere; the Worker never has them).

## Switching it on (owner steps)

Nothing shows to golfers until at least one of these is set. Neither costs anything beyond the Apple developer account.

1. **Google** (free). In Google Cloud Console, create a project, set up the OAuth consent screen (app name Fairway Flow,
   support email hello@playfairwayflow.com, privacy page https://playfairwayflow.com/privacy), then create an
   OAuth client ID of type *Web application* with authorised JavaScript origin `https://playfairwayflow.com`
   (and the workers.dev address while testing). Copy the client ID.
2. **Apple** (needs the $99/year developer account). In Certificates, Identifiers & Profiles, make a *Services ID*
   (for example `com.playfairwayflow.signin`), turn on Sign in with Apple, add the domain `playfairwayflow.com`
   and the return URL `https://playfairwayflow.com/play`. Copy the Services ID.
3. **Cloudflare.** Workers & Pages, fairwayflow, Settings, Variables: add `GOOGLE_CLIENT_ID` and/or `APPLE_SERVICE_ID`
   (plain text is fine; they are public ids, not secrets). Redeploy.

## Still to do before the phone apps ship

- The website and the Worker copy work as above. **playfairwayflow.com is still the GitHub Pages copy with no server,**
  so sign-in and friends only appear there once the site moves onto the Worker.
- In the iPhone and Android apps, Google blocks sign-in inside an app's web view, and Apple's web sign-in is clumsy there.
  The store apps need the native sign-in plugins (Sign in with Apple, Google Sign-In) handing the same token to
  `/api/auth/apple` and `/api/auth/google`. Apple also requires Sign in with Apple whenever Google sign-in is offered.
- Apple requires a way to delete the account inside the app. That is in Settings, Account.

## API

| Method and path | What it does |
| --- | --- |
| `GET /api/auth/config` | Which sign-ins are switched on |
| `POST /api/auth/google`, `POST /api/auth/apple` | `{ token, name? }` → `{ session, me }` |
| `POST /api/auth/out` | Ends this sign-in |
| `GET/PUT/DELETE /api/me` | Your account; PUT takes `name`, `user`, `share: { hc, rounds }` |
| `POST /api/me/code` | A new friend code |
| `GET/PUT /api/me/rounds` | The backup; PUT takes `{ rounds, summary }` |
| `GET /api/friends` | Friends, requests to you, requests from you |
| `POST /api/friends/add`, `/answer`, `/remove` | `{ code }`, `{ id, yes }`, `{ id }` |

Every call after sign-in sends `Authorization: Bearer <session>`. Tests: `app/tests/golfers.test.mjs`.
