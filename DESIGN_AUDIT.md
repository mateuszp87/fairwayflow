# Design audit

December 2026. Every route of the website, the golfer app and the course log in, at 375x812 (phone) and 1440x900 (desktop), in the states a person meets: first visit with nothing saved, a round under way, the score sheet, the Clubhouse, an error opening a course, and the live demo. Each screen was photographed and its rendered styles were read back from the browser: every font, size, colour pair, corner radius, shadow and tap target. The script is `/tmp/aud.cjs` in the working copy; rerun it after any visual change.

The app has no dark mode, so there is nothing to check there. The dark hole-screen sheet and the dark website hero are checked as part of the light pages.

Status key: **Fixed** means changed and checked again on screen. **Waiting** means it depends on which visual direction is picked (see the "Pick a look" design canvas), so it is fixed in that pass.

## Critical

| # | What is wrong | Where | Fix | Status |
|---|---|---|---|---|
| C1 | The type reads as generic and machine-made. Two families do overlapping jobs: Hanken Grotesk and Archivo ("Yardage"), the second in three cuts (Narrowed, Tight, Wide). Barlow Semi files are still loaded, though Barlow was dropped. 31 different text sizes are used, from 10px to 79px, so nothing feels deliberate. | `app/public/app.css` (all `@font-face`), `book.css` `--sans` and `--num`, `site.css` | One pairing from the chosen direction. A 9-step size scale: 12, 13, 15, 17, 20, 24, 32, 44, 64 (plus one display size). Remove unused font files. | Fixed: one family, Outfit, a rounded geometric sans, for text and numbers in the app and the site. Hanken, Archivo, Barlow and "Yardage" files removed. |
| C2 | The palette reads as University of Oregon: deep green (`#0f3d2e`, `#1f5a3e`, `#17472f`) with lime (`#b9f27c`) and yellow (`#ffd24a`, `#ffd25a`). Colours are defined three times, in `app.css`, `book.css` and `site.css`, under clashing names (`--green`, `--pine`, `--deep`, `--night`, `--flag`, `--sun`). | `app.css` `:root`, `book.css` line 4, `.fx` block, `site.css` `:root` | One token set: a neutral ground, ink, one secondary text colour, one rule colour, one status green and one accent, used only for live numbers. | Fixed: white ground, ink `#13201a`, secondary `#56635c`, soft tile `#f1f4f2`, one green `#0e7a46` (dark `#0b6239`, tint `#e8f4ed`), light green `#86e3a8` only on the dark map. Every yellow is gone; waits use orange `#e8833a`. |

## High

| # | What is wrong | Where | Fix | Status |
|---|---|---|---|---|
| H1 | About 1,000 tap targets under 44px. Website nav and footer links were 33px tall, film-step buttons 24px, form inputs 30px, segment buttons 38 to 42px, the "Get the app" header button 34px, hole list rows 43px. | `site.css` `.foot .grid a`, `.reelbar>div button`, `.tabs button`, `.btn.small`, `.rail button`, form inputs. `book.css` `.pick2`, `.a-pick`, `.g-bar`, `.g-rail`, `.st-get`, `summary`, the desktop hole list (`.y-index`). `app.css` `.st-get` | `min-height:44px` (and width where the control is square). The desktop hole list now scrolls on short screens instead of squeezing its rows. | Fixed |
| H2 | Tab bar labels at 11.5px, the smallest text on the busiest screen, 180 times. Hard to read in sun. | `book.css` line 47 | 12.5px | Fixed |
| H3 | The disabled "Pick your score" button was white on pale green, about 2:1, so it looked broken, not waiting. | `.main:disabled` in the score sheet | Light fill, ink-grey text, a thin outline: readable, clearly not ready | Fixed |
| H4 | 13 different corner radii (4, 7, 8, 9, 10, 11, 12, 13, 14, 16, 18, 99px and 50%) and 25 different shadows. Nothing lines up between components. | `book.css`, `app.css`, `site.css` throughout | Three radii from the chosen direction (controls, sheets, round avatars). One shadow, only for things floating over the map. | Fixed: pill buttons (999px), tiles 16 to 22px, sheets 24px. Tiles have no borders or shadows. |
| H5 | The same green logo banner heads Find a course, Card and Pace. Seen three times it looks like a template. | `play-main.mjs` (Find a course), `pages.mjs` (Card), `pace.mjs` (Pace) | Plain page titles. The mark appears once, in the top bar. | Fixed: plain titles on Card and Pace; Find a course has no banner; the mark sits once, in the white top strip. |
| H6 | Boxes around everything: the Clubhouse list rows have tinted icon tiles, the tee picker has a card per tee with a bar under it, and the You tab has card on card. | `clubhouse.mjs`, `card.mjs` tee list, `me.mjs`, `you.mjs` | Hairline rows and white space. Keep boxes for things that are different in kind: a sheet, a map overlay, a bag tag. | Fixed: tiles are soft grey with no outlines, the tee length bars are gone, the You header is a profile with three soft tiles. |
| H7 | With no handicap yet, the You header showed a big yellow dash. | `me.mjs` `Hero` | "Not yet" in normal text | Fixed |

## Polish

| # | What is wrong | Where | Fix | Status |
|---|---|---|---|---|
| P1 | The automated contrast check flagged 66 places, all text over the home page film or photos. Checked by eye: the shading behind them holds. No solid-colour text failed 4.5:1. | `site.css` hero, reel captions | Keep a dark scrim behind any text on a photo; check again with the new palette | Checked |
| P2 | Text flagged as cut off is screen-reader-only text (`.sr`), which is meant to be hidden. | everywhere `.sr` is used | None | Checked |
| P3 | The You tab's page links scroll sideways on a phone, and the first one is half cut off with no hint that there is more. | `book.css` `.u-nav` | Fade the edges, or fewer links with "More" | Waiting |
| P4 | The phone pictures on the golfers and courses pages are shrunk real screens, so their buttons are 38px. They work, but are small. | `site/pages/golfers.html`, `courses.html` | Show them bigger on phones, or make them view-only with one "Try it" button | Open |
| P5 | Opening a course that does not exist says "That course did not open. Try again in a moment." For a dead link that sends people to retry something that will never work. | `play-main.mjs` `reason()` | Tell a missing course apart from a network failure: "We could not find that course. Search for it by name." | Open |
| P6 | Monospace only for big numbers if Direction A is picked. Never for small labels, where it reads as a template. | type scale | Rule below | Rule |

No horizontal scrolling leaked on any page at 375px. No script errors on any route.

## Lessons and design rules

Follow these on every visual change, so the app does not drift back.

1. **One pairing, one scale.** One family for words and one for numbers, from the token file. Sizes only from the scale. No new `font:` shorthand with a one-off size.
2. **Numbers never jitter.** Yardages, scores, times and handicaps use the number face with tabular figures. Every on-course number someone reads at arm's length is 24px or more.
3. **One accent, for live data only.** The accent marks what is changing right now: the yardage you are reading, your pace, a live marker. Never decoration, never a background wash. Status colours (on pace, waiting) are separate and always paired with words.
4. **Text is 4.5:1 or better.** That includes grey labels and anything sitting on a photo or the map. Under 24px, check the real pair, not the swatch.
5. **44px or more for anything a thumb presses,** including segment buttons, list rows, icon buttons and links in footers.
6. **Smallest text is 12px.** On-course labels are 13px or more.
7. **Three radii, one shadow.** Controls, sheets, and round things. A shadow only on things floating over the map or photo.
8. **Hairlines before boxes.** Separate rows with 1px rules and space. A box has to mean something: a sheet, a card you can tap as one, a tag.
9. **No repeated banners.** The logo appears once per screen at most. Page titles are words.
10. **Golf words, plain words.** "To the centre", "Plays 385", "Score hole 7", "Shoot 85 to bring it down". No filler, no slogans in the app.
11. **Check it the way it is used.** After any visual change, rerun the audit at 375x812 and 1440x900. Look at the hole screen in direct sun if you can.

12. Two typefaces. Gabarito (700) for titles and every number: yardages, scores, times, handicap. DM Sans for reading text, labels and tabs. Labels are plain sentence case, never mono caps. tabular-nums everywhere so columns line up.
13. 60-30-10. Alabaster ground `#f6f5f0`, white cards with a 1px `#e2e0d8` border, forest `#1b4d3e` for the main button, the active tab and the handicap card.
14. Pop comes from soft tints, not loud colour: sage `#e2ede4`, sky `#e3ebf3`, sand `#f3ead9`, clay `#f4e3dc`, heather `#ece6f1`, each with a deep icon colour. Use them for stat tiles, row icons and the course search tiles. One dark feature card per screen at most.
15. The hole screen is dark glass (`#121915` at 90% with blur), white type, no green fills. Waits get a small orange dot (`#e08a4d`), not a coloured block.
16. Group colours on the map are muted club colours (clay, heather, lake, rose, ochre-brown, forest, slate, walnut). Blue is always you.
17. Spacing on 4 and 8. Radius: pills 999, cards 20 to 24, sheets 28. One main action per screen. Cut any second line that only explains the first.
