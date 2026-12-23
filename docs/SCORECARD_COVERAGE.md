# Scorecard and rating coverage check (December 2026)

90 real golf places near 18 US cities (Seattle to Boston, Phoenix to Orlando), run through the app's own loaders: map from OpenStreetMap, card from OpenGolfAPI, checked against the holes. Full results: `scorecard-coverage-2026-12.json`.

| Result | Places |
|---|---|
| Every tee rated | 37 |
| Some tees rated | 11 |
| Card found, no ratings | 10 |
| Map found, no card that fits | 10 |
| Fewer than 9 holes drawn on the map | 22 |

- Of the 53 places with an 18-hole map: 36 (68%) have every tee rated, 10 some, 3 none, 4 no card.
- On the cards found, 201 of 238 tees (84%) carry a rating and slope.
- The 22 map failures are mostly ranges and academies, but also full clubs whose holes nobody has drawn yet (Dallas Country Club, Edina Country Club, Waverly Country Club, Pine Lakes).
- Wrong data found: Bethpage Black was given the Green course's card (same park). Fixed: a card naming a different course at the same club is now refused (`otherCourse` in `shared/scorecard.mjs`). Some ratings are out of order (a shorter tee rated harder than a longer one at Riverwalk, Dunes Golf & Beach, Cold Spring, Robert T. Lynch), likely men's and women's mixed up in the source.
- Pine Ridge: OpenGolfAPI lists Blue, White, Gold and Red tees whose yardages match none of the club's current tees (One to Four), so no ratings are shown rather than wrong ones.
