# Fairway Flow Apple Watch companion

The browser preview is `/watch/`. It is an interactive rendering, not an Apple Watch installation. Its phone is the existing Golfer component on a simulated Day: score writes change that component's round, not an independent mock scorecard. The preview makes no real location, notification or haptic requests.

This directory also contains a native watchOS 10+ SwiftUI app, a WatchConnectivity receiver, and XcodeGen configuration. The iPhone's local Capacitor plugin is registered in `ios/App/App/CapacitorView.swift`; `src/native.mjs` exposes it to the same optional Golfer companion interface. Android has no Apple Watch plugin. No account, network endpoint or server-side coordinates are added for the watch.

## Build on a Mac

1. Install Xcode with a watchOS Simulator runtime and XcodeGen.
2. Run `xcodegen generate` in this directory, then open `FairwayFlowWatch.xcodeproj`. Build the FairwayFlowWatch scheme for a watch simulator. CI checks this unsigned build along with the iPhone build.
3. The existing `../ios/App/App.xcodeproj` now also includes a FairwayFlowWatch target, a shared scheme, an App target dependency and **Embed Watch Content** phase. Open that project for a paired build. Select the same signing team for both targets. The companion identifiers are `com.fairwayflow.app` and `com.fairwayflow.app.watchkitapp`. Signing requires your Apple developer account; no signing credentials are included here.
4. Build/sync the iPhone app, install both apps on a paired simulator/device, and start a round on the iPhone.

The watch opens in a waiting state until the phone publishes an active round. Yardages, hole, score, pace, messages and the user's own scores are sent as a local WatchConnectivity application context. The phone remains the source of truth. The watch follows the actual round hole, not a different hole being inspected on the phone. The watch shows yardages, pace and scores. Course maps stay on the phone; no course geometry or own-position coordinates are included in the companion snapshot.

Actions require a reachable phone, a recent snapshot, and a matching round and hole. The phone validates score, putt and chip bounds and returns an acknowledgement; the watch does not claim a successful save before acknowledgement. Unreachable or stale actions fail visibly instead of silently queueing an old score to a different hole. Shots require movement from the previous shot. Menus hand Clubhouse/food ordering to the phone. Native text uses Dynamic Type and system rounded numbers; the browser rendering uses the site's Gabarito and DM Sans fonts.

## Device acceptance still required

Neither watch code nor the iPhone WatchConnectivity bridge has been tested on real Apple devices in this Cloud workspace. CI compilation is a build check, not device validation. Test fresh install/pairing, no Watch installed, round start/end, both directions of score edits, viewing a different phone hole, duplicate/stale commands, disconnect/reconnect, small/large cases, VoiceOver, large text, battery use and range recovery.

The current snapshot publisher runs while the golfer UI is mounted, including a foreground heartbeat. iOS may suspend web-view JavaScript in the background. Continuous locked-phone yardages and background delivery are **not guaranteed by this implementation**; validate and extend the native location-to-watch path before claiming pocket operation. No independent Watch GPS session, complications, Smart Stack widget, HealthKit workout, watch food checkout or watch App Store release is included here.


## Guided hole scoring and recording

The 42mm and 46mm browser cases use one ridged Digital Crown: wheel/drag turns it, pressing returns to Play. The side button opens More. Scoring advances through strokes, fairway (par 4/5 only), green in regulation, chips, putts, and review. Back and Skip preserve the distinction between unknown details and zero counts. Saves update the phone's existing score fields without replacing other players or phone-only details. The native SwiftUI scoring flow sends explicit skipped-field names because WatchConnectivity property lists cannot carry JSON nulls.

Birdies use the phone's ring, colour treatment, stamp motion and the same Hill/walking-golfer artwork, scaled for the watch. Reduced motion keeps a static celebration. Native delivery remains subject to the device acceptance limits above.

The silent `/watch/` video records the actual browser Golfer and Watch components using one simulated, time-compressed round. Both displays receive the same hole, yardages, pace and saved scores. The phone appears beside the watch, with no separate hole diagram. The video leads the page, has captions, a poster and a text walkthrough, and loops silently. Playback pauses offscreen, honours manual pause and stays manual under reduced motion. The interactive demo follows below. To regenerate: build and serve the site; run `app/scripts/record-watch-demo.cjs` with Playwright, Chromium and ffmpeg available (`PLAYWRIGHT_PATH`, `CHROMIUM_PATH` and `WATCH_PREVIEW_URL` can override local paths). The recording stage is `/watch/?watch-film=1`. A short closing dissolve returns both devices to the exact opening tee frame for the loop. The recording script checks phone/watch yardages at the tee, fairway, approach and reset. It is separate from the interactive phone's round and writes no real scores.

The browser watch Play screen uses large yardages, front/back distances and pace, without a map or hole overview. The phone keeps the course map. Fairway scoring arranges Left, Hit, Right and Short around a simple target, matching the phone’s directional input without showing a miniature course. Browser and native watch choices save the same fairway direction into the phone scorecard. The watch celebration uses the complete Hill artwork with `meet` fitting rather than cropping the SVG. Native device behaviour still requires the acceptance checks above.


## Target and pace display

When a golfer moves the phone target on the active hole, the watch’s main yardage switches to **Phone target**, including its plays-like value. Pin distance remains separately labelled. Resetting the phone target restores the normal pin/front/back view; viewing another hole on the phone does not publish that hole’s target as the watch’s active target. Only distances travel through the companion snapshot, not target coordinates.

Pace separates **Estimated time left** (a duration, from the phone’s round clock) from **Finish between** (clock times with AM/PM). The display states whether the clock times use the course or phone time zone. A single finish estimate is labelled **Estimated finish**. Missing timing is shown as Updating rather than zero. The browser demo’s status clock follows the simulated round time, so it agrees with the remaining duration. The native SwiftUI app uses the same target and pace fields; older snapshots can omit the new optional fields.
