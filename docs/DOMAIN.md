# Moving playfairwayflow.com onto the Cloudflare Worker

Today playfairwayflow.com is served by GitHub Pages, a copy of the site with no server behind it. So live pace, group
rounds, sign-in and friends don't work there. The Worker (`fairwayflow`, named `monad-good` until Dec 26, 2026) already serves the full app with its server.
Pointing the domain at the Worker gives the website everything. Nothing in the code needs to change: the Worker's build
already uses `https://playfairwayflow.com` as its address.

Takes about 10 minutes. The site may be unreachable for a minute or two between steps 2 and 3.

## 1. Check the Worker works

Open https://fairwayflow.palusinskimateusz1.workers.dev/ and https://fairwayflow.palusinskimateusz1.workers.dev/play
and make sure they look right.

## 2. Remove the DNS records that point at GitHub

Cloudflare dashboard, playfairwayflow.com, **DNS**, **Records**. Delete the records for `playfairwayflow.com` (shown as `@`)
and `www` that point at GitHub: `A` records to `185.199.108.153`, `.109.153`, `.110.153`, `.111.153`, any `AAAA` records to
`2606:50c0:...`, and a `CNAME` to `mateuszp87.github.io`. Leave email records (`MX`, `TXT`) alone.

## 3. Add the domain to the Worker

Cloudflare dashboard, **Workers & Pages**, **fairwayflow**, **Settings**, **Domains & Routes**, **Add**, **Custom domain**.
Add `playfairwayflow.com`, then add `www.playfairwayflow.com` the same way. Cloudflare creates the DNS records and the
certificate itself. It is usually live within a few minutes.

## 4. Tell GitHub Pages it no longer owns the domain

GitHub, the fairwayflow repo, **Settings**, **Pages**, **Custom domain**: clear it and save. The Pages copy keeps
working at its github.io address as a backup.

## 5. Check

- https://playfairwayflow.com/play opens the app, and https://playfairwayflow.com/api/health answers `{"ok":true,...}`.
- Start a round at any course with "Join everyone out today" on: it should say "Your round is live".
- When you set up Google sign-in (docs/ACCOUNTS.md), use `https://playfairwayflow.com` as the authorised origin.

## Undo

Remove the two custom domains from the Worker, put the GitHub DNS records back, and set the custom domain in Pages again.
