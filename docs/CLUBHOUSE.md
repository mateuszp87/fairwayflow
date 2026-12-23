# Clubhouse tab: what golfers see, and what the course side builds

The Clubhouse is the golfer app's first tab once a round starts. It works at every course, and partner courses can fill in more.

## What golfers see

- **Top picture.** The course's own photo if it has set one, otherwise the course from above (the same aerial as the scorecard and recap). Never a stock photo with the course's name on it.
- **Storm warnings.** Thunderstorm, tornado, hail and severe-weather warnings in force at the course, from the National Weather Service (`/alerts/active?point=`). Shown at the top with "If you hear thunder, head in." This is the weather service's warnings, not live lightning detection, and the app never says it is.
- **Food and calls.** Partner courses with food on: order for the turn or the 18th. Kitchen and pro shop numbers sit side by side. A course with no kitchen number: one pro shop button and the line "We don't have the kitchen's number for this course. The pro shop can put you through."
- **Food at the turn.** The existing "Hungry at the turn?" alert, around the 8th hole. Tapping it now opens a sheet with the order button (partner) or the call button (everyone else). "Don't ask again" switches off the same alert the Pace tab lists.
- **Tell the course** (joined groups only): one list.
- **At the course:** weather (temperature, wind, chance of rain, and whether it was measured nearby or forecast), today's pins (18 small greens with the cup on each, and where each pin came from), restrooms and water (nearest hole, and yards from you when location is on), course rules.
- **Your round:** Finish early and Leave first. Start over is last, outlined in red, and asks before it clears the card.

## Data (already in the server)

New course settings in `shared/engine.mjs` (`newSettings`), sent to joined golfers in their view:

- `settings.photo` — a web address for the course's own photo. `null` means golfers see the aerial.
- `settings.rules` — up to 8 short lines, for example `Cart path only on holes 3 and 7 today`. The first one shows under "Course rules".
- `settings.spots` — `[{ k: 'restroom' | 'water', at: [x, y] }]` in course-map metres. These are added to what OpenStreetMap lists for the course (`amenity=toilets`, `amenity=drinking_water`, read in `shared/osm.mjs` into `map.spots`).

## What the course side builds

1. **Course photo.** Upload one wide photo (at least 1200 px across) in settings. Saves to `photo`.
2. **Rules for today.** A short list staff can edit each morning, with "Cart path only" as a one-tap option per hole. Saves to `rules`.
3. **Restrooms and water.** On the course map, tap to drop a restroom or water marker; drag to move, tap to remove. Saves to `spots`.

Staff actions for these three are not written yet; they belong with the other settings actions in the server.
