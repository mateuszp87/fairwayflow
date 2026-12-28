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

The current snapshot publisher runs while the golfer UI is mounted, including a foreground heartbeat. iOS may suspend web-view JavaScript in the background. Continuous locked-phone yardages and background delivery are **not guaranteed by this implementation**; validate and extend the native location-to-watch path before claiming pocket operation. No independent Watch GPS session, HealthKit workout, watch food checkout or watch App Store release is included here. The bundled WidgetKit extension is a launch shortcut, not a live yardage complication.


## Guided hole scoring and recording

The 42mm and 46mm browser cases use one ridged Digital Crown: wheel/drag turns it, pressing returns to Play. The side button opens More. Scoring advances through strokes, fairway (par 4/5 only), green in regulation, chips, putts, and review. Back and Skip preserve the distinction between unknown details and zero counts. Saves update the phone's existing score fields without replacing other players or phone-only details. The native SwiftUI scoring flow sends explicit skipped-field names because WatchConnectivity property lists cannot carry JSON nulls.

Birdies use the phone's ring, colour treatment, stamp motion and the same Hill/walking-golfer artwork, scaled for the watch. Reduced motion keeps a static celebration. Native delivery remains subject to the device acceptance limits above.

The silent `/watch/` video records the actual browser Golfer and Watch components using one simulated, time-compressed round. Both displays receive the same hole, yardages, pace and saved scores. The phone appears beside the watch, with no separate hole diagram. The video leads the page, has captions, a poster and a text walkthrough, and loops silently. Playback pauses offscreen, honours manual pause and stays manual under reduced motion. The interactive demo follows below. To regenerate: build and serve the site; run `app/scripts/record-watch-demo.cjs` with Playwright, Chromium and ffmpeg available (`PLAYWRIGHT_PATH`, `CHROMIUM_PATH` and `WATCH_PREVIEW_URL` can override local paths). The recording stage is `/watch/?watch-film=1`. A short closing dissolve returns both devices to the exact opening tee frame for the loop. The recording script checks phone/watch yardages at the tee, fairway, approach and reset. It is separate from the interactive phone's round and writes no real scores.

The browser watch Play screen uses large yardages, front/back distances and pace, without a map or hole overview. The phone keeps the course map. Fairway scoring arranges Left, Hit, Right and Short around a simple target, matching the phone’s directional input without showing a miniature course. Browser and native watch choices save the same fairway direction into the phone scorecard. The watch celebration uses the complete Hill artwork with `meet` fitting rather than cropping the SVG. Native device behaviour still requires the acceptance checks above.


## Pin distance and pace display

The watch always shows distance to the pin. Moving or resetting the phone’s planning target leaves the watch yardage and its pin plays-like value unchanged. Front/back distances remain available; on the green, the readout uses feet (or metres). Phone target coordinates and distances are not sent through the companion snapshot, and older target fields are ignored by the browser and native watch UI.

Pace separates **Estimated time left** (a duration, from the phone’s round clock) from **Finish between** (clock times with AM/PM). The display states whether the clock times use the course or phone time zone. A single finish estimate is labelled **Estimated finish**. Missing timing is shown as Updating rather than zero. The browser demo’s status clock follows the simulated round time, so it agrees with the remaining duration. The native SwiftUI app uses the same pin and pace fields; older snapshots can omit the new optional fields.


## Confidence, course requests and quick return

The phone sends a location **fix timestamp** separately from the snapshot heartbeat, plus the source and reported accuracy, never coordinates. Play shows Live GPS only for a fix at most 30 seconds old with accuracy within 25 metres. Older fixes say Last GPS with age; coarse fixes, manual positions, simulated positions, tee estimates and finding-location states have separate labels. The browser and native view age this indication even while the phone heartbeat continues. This describes fix freshness, not guaranteed distance accuracy or background reliability.

The phone’s existing next-tee detection (good fix, sustained presence, only the next hole) now publishes a confirmation prompt to the watch. Confirm moves to that tee; Not yet dismisses the phone prompt too. No automatic hole advance or skipped-hole jump is added. An unsaved-score warning remains visible. Native prompts give one gentle haptic per new detection. The interactive website has a labelled next-tee simulation that enters the same phone prompt state.

More offers We’re waiting and Need assistance, with confirmation, a hole number, and acknowledgement from the existing course reporting API. Only golfers joined to a course can send. A reported wait is staff context; it neither accuses another group nor overrides measured pace. Repeated open reports are deduplicated by the existing engine. No request is silently queued or shown as sent on failure. The website’s sample pro-shop inbox is simulated and contacts nobody.

Optional scoring pages have a small top-right Skip control. Unknown stats remain null; they do not become zero. Save score only is visible near the top of the initial score page, leading to review before save.

FairwayFlowShortcut is a separate WidgetKit target embedded in the Watch app in both Xcode projects. Add its circular, rectangular or inline complication to a compatible face, or use the rectangular widget in Smart Stack. It opens fairwayflow://play and selects the active Play page; it contains no live round data or background location work. With no round, it opens the start-on-phone screen. Verify installation, widget gallery discovery, deep links and return behavior on a paired device before release. The website offers a labelled watch-face shortcut simulation.
