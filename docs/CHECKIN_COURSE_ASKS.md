# Check-in: asks for the course side

The golfer side of check-in is built: a get-ready link for confirmation texts (`/play?c=<course>&ready`), a short "what gets shared" list on the tee-time picker, and location sharing that stops by itself after ten minutes away from the course or when the round ends. These are the course-side pieces that would make the shadow pilot at Pine Ridge work well. They are suggestions for whoever owns the course screen, not changes made to it.

## 1. Checked in or not, on the tee sheet

The starter needs to see at a glance which groups have checked in, so they can nudge the ones that have not.

- On each tee time in the staff tee sheet: **Checked in** (a group phone joined) or **Not yet**.
- The data is already there: each group has `joined`.
- A count at the top of the day: "14 of 22 groups checked in".

## 2. A "No phone" button

Some groups will have no phone, or nobody willing. The starter taps **No phone** on that tee time.

- The group still counts and still gets an estimated position from its tee time, like groups do today.
- It stops showing as "Not yet", so the starter is not nudging them again.
- It is counted separately in the day's numbers, so the course can see how many groups had no phone.

## 3. The get-ready link for the confirmation text

Somewhere on the tee sheet or sign screen, show the course's link to paste into foreUP's confirmation or reminder message:

`https://playfairwayflow.com/play?c=<course id>&ready`

It cannot carry the day's code. Golfers still check in with the sign at the course, so nobody joins from home.

## 4. Numbers for the shadow pilot

At the end of the day, the course and we want to know:

- groups on the tee sheet, groups checked in, groups marked No phone
- how long after arrival groups checked in, if we can tell
- how much of each checked-in round had a position (holes with a spot vs holes played)

## 5. Kinds of course messages (decided Dec 23)

The course can send a group four kinds of message. Each needs a kind so the golfer app can treat it right:

| Kind | Golfer can mute it | Example |
|---|---|---|
| Weather and lightning | No | "Play is on hold. Head to the nearest shelter." |
| Pace nudge | Yes, and capped per round | "The hole ahead is clear, feel free to keep moving." |
| Food ready | Yes | "Your order is ready at the turn." |
| Note from staff | Yes | "Cart path only on 7 today." |

Messages go to every phone in the group that allowed notifications, and show in the app for the rest. Pace nudges should be worded as help, never as a warning.

## Ask: the course confirms its own scorecard (for the course desktop site)

Why: the golfer app shows every tee's yards hole by hole, par, stroke index, and the official Course Rating and Slope for men and women. Most of it comes from GolfCourseAPI, which matched the USGA's own list exactly at Pine Ridge, but no outside source is right for every course every season. A partner course confirming its card is the only way to be 100% sure for that course.

What the course screen would need (the golfer side is ready to read it):

- A "Your scorecard" page showing what golfers currently see: each tee (name, colour), yards per hole, par per hole, stroke index (men's and women's), and Course Rating / Slope for men and women, with where each number came from.
- Two actions: "This is right" (stamps the card as confirmed by the course, with the date) and "Fix something" (edit any number; ratings must come from the course's current USGA rating letter).
- Par can differ by tee on some courses (for example a hole that is a par 5 from the back and a par 4 from the front). The page should allow a par per tee per hole.
- Saved through the existing course API as `card: { by: 'course', at, tees: [{ name, color, yards[], par[], hcp[], hcpWomen[], men: [cr, slope], women: [cr, slope] }] }`.

Golfer app behaviour once a course has confirmed its card: the course's card wins over every other source, the scorecard shows "Confirmed by the course" with the date, and the 90-day recheck from GolfCourseAPI no longer changes it.

## Ask: food ordering stays off until the course enters its own menu (for the course desktop site)

Why: the shared engine ships with a placeholder menu (hot dog, turkey sandwich, breakfast burrito, water, sports drink) in `settings.food.menu`. If a course turns ordering on without changing it, golfers see a menu that isn't the course's. We don't show anything made up to golfers.

What the course screen would need:

- The Kitchen settings show the menu as empty for a new course, not the placeholder list.
- The "Take orders" switch can't be turned on until the menu has at least one item the course typed in itself.
- Each item: name, and optionally a price shown to golfers ("Hot dog, $6"). Golfers still pay at the counter.
- An easy way to turn ordering off for the day (grill closed, out of stock) without losing the menu.
- Saved through the existing course API as `food: { on, menu: [...], own: true }`. Once this exists, the golfer app should only show "Order food" when `on && own` are both true (a one-line change on the golfer side, which I can make when the field lands); otherwise it shows the call button (kitchen, then pro shop) when the course's phone number is known.

Golfer side at every other course: no ordering, just a one-tap call to the kitchen or pro shop using the number from the course's own listing. The public site and the home film only claim ordering "at courses that take orders".
