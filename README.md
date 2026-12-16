# Fairway Flow

**Live site: https://playfairwayflow.com**

Know where everyone is on the golf course. Golfers see the wait ahead, yards to the green and when they will finish. Courses see what needs doing.

It is one product with three ways in:

| Who | Where | What they get |
| --- | --- | --- |
| Anyone | `/` | The public site: what it does, a live demo, how to get the app |
| Golfers | `/play` | The golfer app. Scan the sign or type today's code. No account. |
| Courses | `/manage` | Course log in: pro shop, rangers, grounds crew, kitchen, manager |

## Start here

You need Node 20 or newer. There is nothing to install.

```sh
npm run demo
```

Then open http://localhost:8080. The demo is a made-up morning running at 20 times normal speed. The staff code is `demo` and the golfer code is `DEMO`.

```sh
npm test
```

To make a copy of the public site for a static host, run `npm run site`. See [app/README.md](app/README.md#put-only-the-public-site-online).

## How changes go live

1. Make a branch, and open a pull request into `main`.
2. GitHub runs the tests. Wait for them to pass, then merge.
3. Anything merged into `main` is published to https://playfairwayflow.com in a few minutes. If a test fails, the live site stays as it was.

The Actions tab shows each publish, under **Site**. The domain is on Cloudflare and the hosting is GitHub Pages.

## Where things are

| Folder | What it is |
| --- | --- |
| `app/` | **The product. Work here.** See [app/README.md](app/README.md) |
| `app/site/` | Public site pages, plain HTML |
| `app/public/` | Golfer app, course app, styles, course maps |
| `app/shared/` | The traffic engine: waits, finish times, the to-do list |
| `mobile/` | iPhone and Android apps, built from the same golfer app. See [mobile/README.md](mobile/README.md) |
| `docs/ideas.md` | Every idea so far: built, waiting, or dropped, and why |
| `dist/`, `tests/`, `scripts/` | The old prototype, kept for reference. Nothing new uses it, apart from `npm run maps`, which reads its course data |

Read [CONTRIBUTING.md](CONTRIBUTING.md) before changing anything.

## Before real golfers use it

- Put it on a host with https and a long `STAFF_CODE`. See [app/README.md](app/README.md#run-it-for-real).
- Test the finish times on a real course. So far they have only been checked against simulated days.
- Remove the old media. `dist/assets` holds Golf Digest and CoursePreview footage that is not licensed for a commercial release, and this repo is public. The new site uses none of it. Deleting the files is not enough, because they stay in the git history.
- Have someone review the privacy page.
