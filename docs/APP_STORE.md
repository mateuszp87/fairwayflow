# Getting Fairway Flow into the App Store and Google Play

The phone apps live in `mobile/`. They are the golfer app from `app/public`, wrapped with Capacitor, plus what only a real app can do: location that keeps working when the phone is locked, alerts in your pocket, haptics, and opening the app's own Settings page. One codebase: change `app/public`, rebuild, and both apps get it.

## Where it stands

- iPhone and Android projects exist and build in GitHub on every push (Android makes a test APK under Actions).
- App icon and splash screen use the Fairway Flow mark on forest and alabaster.
- Location wording that Apple and Google show golfers is in `mobile/ios/App/App/Info.plist`.
- **Not yet run on a real phone.** The first real test is walking a few holes with it locked in a pocket.

## What only you can do (accounts and money)

1. **Apple Developer Program**, $99 a year, in your name or a company's. A company account (needs a D-U-N-S number) shows the company as the seller; an individual account shows your name.
2. **Google Play Console**, $25 once.
3. **Pick the app id.** `com.fairwayflow.app` is a placeholder. `com.playfairwayflow.app` matches the domain you own. It cannot change after release.
4. **A Mac with Xcode**, or let GitHub build the iPhone app on its Mac machines once the signing keys are added as repository secrets (you add them; Claude never handles keys).

## Store listing (draft)

- **Name:** Fairway Flow
- **Subtitle (30):** Golf GPS, scores and pace
- **Keywords (100):** golf,gps,yardage,rangefinder,scorecard,handicap,pace of play,greens,caddie,course map,tee times
- **Promotional text:** Yards to the pin, a real look at the green, and the group ahead before you hit.
- **Description:**
  Fairway Flow is a golf GPS made for walking a course, not just riding it.
  - Yards to the front, pin and back, with what each shot plays like after hills, wind and cold.
  - The green in 3D, so you can see which way a putt runs. Move the pin to where it really is today.
  - Score every hole with putts, fairways, greens, chips, sand and penalties, and see where you lose shots.
  - A handicap worked out the way the USGA does it.
  - At courses that use Fairway Flow: the group ahead, your wait, your finish time, and ordering food at the turn.
  No account needed. Your scores stay on your phone.
- **Category:** Sports. **Age rating:** 4+.
- **Support URL:** https://playfairwayflow.com/contact/ **Privacy URL:** https://playfairwayflow.com/privacy/

## App privacy answers (Apple) and Data safety (Google)

- **Precise location:** collected, for app functionality (yards, checking in at each tee, pace). Not linked to identity. Not used for tracking.
- **Names:** only the first name a golfer types for a live round, for app functionality, deleted within about a day.
- **Contacts, photos, health, purchases, browsing, identifiers, diagnostics:** not collected. The profile photo stays on the phone.
- **Tracking:** none. No ads, no analytics SDKs.

## Notes for Apple's reviewer

> No sign-in is needed. Location features are made for a golf course. To try the app anywhere: open Courses, pick Pine Ridge Golf Club, tap Play here, then Start on hole 1. Yardages, the 3D green, scoring and the score celebration all work away from a course. The group ahead and pace only appear at courses that use Fairway Flow.
>
> Background location: it starts only when a golfer starts a round, keeps their group checked in at each tee while the phone is in a pocket, and stops when the round ends or they turn it off. Android shows a notification the whole time it runs.

## Screenshots

6.9 inch iPhone screenshots (1290 by 2796) are made from the live app: hole screen, course page, start a round, score sheet, birdie, clubhouse, You. Google Play takes the same pictures.

## Order of work

1. Set the live server address (`FAIRWAY_SERVER`) as a GitHub repository variable so the test builds can connect.
2. Android test build on a real phone: walk a few holes, phone locked.
3. Apple account, then TestFlight to your iPhone and a few friends.
4. Pine Ridge test morning with both of you playing.
5. Submit to both stores.

Later, natively: Apple Watch yardages, a Live Activity on the lock screen with the group ahead, and push alerts from the course (needs a push service).
