# Today's pins: how it works, and what the course side builds

Golfers care whether they have a 5 foot putt or a 40 foot one, and that starts with knowing where the cup is today. Pins move every morning, so the app never pretends: it says where each pin came from.

## Where a golfer's pin comes from (in this order)

1. **Theirs.** A golfer can move the pin on the hole screen (drag it on the green, or tap one of the course's numbered spots). It stays on their phone for the rest of the day and is sent to the course as a report.
2. **The course, today.** Set by staff this morning. Shown as "Set by the course today, spot 3."
3. **Golfers agree.** Two or more groups put it within 4 metres of the same place: "Confirmed by 3 groups today." One stray tap never counts.
4. **The course, an older day.** Shown as "Set by the course on Dec 16. It may have moved since."
5. **Nothing.** "Pin not set today. These numbers are to the middle of the green."

If the course has set a pin and golfers agree on a spot more than 5 metres away, golfers see "2 groups put it about 8 yards from there" with a "Use theirs" button. That is the check on the course's sheet.

Moving the pin changes everything that depends on it: yards and plays like to the pin, the club, and the green read on the 3D green (the putt line and break are worked out to wherever the flag is).

## Data (already in the server)

- `settings.pinAreas[hole] = [{ n, at: [x, y] }]` — a course's numbered pin spots, set once. Pine Ridge numbers its spots; other courses can use any numbers up to 99, up to 12 per green. `at` is in the course map's metres.
- `settings.pins[hole]` — today's pin. One of `{ area, at, on }`, `{ at, on }` or `{ depth: front|middle|back, side: left|center|right, on }`. `on` is the date it was set.
- `day.pinReports[hole]` — golfer reports, one per group per hole, newest wins. `crowdPins(day)` turns them into agreed spots.
- Golfers get `pins`, `pinAreas`, `pinsCrowd` and `today` in their view. Staff get `pinsCrowd` in theirs.

Staff actions (grounds and managers):

- `pin` `{ hole, area }` or `{ hole, at: [x, y] }` or `{ hole, depth, side }` — sets today's pin and stamps today's date.
- `pinareas` `{ hole, areas: [{ n, at }] }` — saves the numbered spots for a green.

Golfer action: `pin` `{ hole, at }` — a report from a joined group.

**Pins for more than one day (golfer side reads this already):** a pin may carry `until: 'YYYY-MM-DD'`. The golfer app treats it as current from `on` through `until`, so a course that leaves its pins for three days sets them once. The staff `pin` action and the engine's `setPin` still need to accept and store `until`; that's the course side's to add.

## What the course side builds

1. **Pin spots setup (once per course).** For each green, the green drawing with taps to drop numbered spots 1 to 6 (or however the course numbers them). Saves with `pinareas`.
2. **Today's pins (every morning, phone first).** Eighteen small greens in a scrolling list. Tap a numbered spot, or tap anywhere for an exact spot. Big targets; the person doing it is holding a cup cutter. Under 3 minutes for 18 holes. Saves each hole with `pin` as they go, so a half finished sheet still helps.
3. **Golfers disagree.** On the live map and the pin sheet, a small orange dot on any hole where `pinsCrowd` is more than 5 metres from the course's pin, with "Move it to where golfers put it" for the manager.
4. **Print the pin sheet.** The same 18 greens with today's spots, for the starter's window.

Design: use the Fairway Flow design system (white cards on alabaster, forest for the one save button, numbered spots as 44px circles, picked spot filled forest).
