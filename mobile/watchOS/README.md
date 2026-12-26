# Fairway Flow Apple Watch companion

The browser preview is `/watch/`. It is an interactive rendering, not an Apple Watch installation. Its phone is the existing Golfer component on a simulated Day: score writes change that component's round, not an independent mock scorecard. The preview makes no real location, notification or haptic requests.

This directory also contains a native watchOS 10+ SwiftUI app, a WatchConnectivity receiver, and XcodeGen configuration. The iPhone's local Capacitor plugin is registered in `ios/App/App/CapacitorView.swift`; `src/native.mjs` exposes it to the same optional Golfer companion interface. Android has no Apple Watch plugin. No account, network endpoint or server-side coordinates are added for the watch.

## Build on a Mac

1. Install Xcode with a watchOS Simulator runtime and XcodeGen.
2. Run `xcodegen generate` in this directory, then open `FairwayFlowWatch.xcodeproj`. Build the FairwayFlowWatch scheme for a watch simulator. CI checks this unsigned build along with the iPhone build.
3. The existing `../ios/App/App.xcodeproj` now also includes a FairwayFlowWatch target, a shared scheme, an App target dependency and **Embed Watch Content** phase. Open that project for a paired build. Select the same signing team for both targets. The companion identifiers are `com.fairwayflow.app` and `com.fairwayflow.app.watchkitapp`. Signing requires your Apple developer account; no signing credentials are included here.
4. Build/sync the iPhone app, install both apps on a paired simulator/device, and start a round on the iPhone.

The watch opens in a waiting state until the phone publishes an active round. Yardages, hole, score, pace, messages and the user's own scores are sent as a local WatchConnectivity application context. The phone remains the source of truth. The watch follows the actual round hole, not a different hole being inspected on the phone. Course geometry is used only for a tee-to-green overview, not an exact location of other players.

Actions require a reachable phone, a recent snapshot, and a matching round and hole. The phone validates score/putt bounds and returns an acknowledgement; the watch does not claim a successful save before acknowledgement. Unreachable or stale actions fail visibly instead of silently queueing an old score to a different hole. Shots require movement from the previous shot. Menus hand Clubhouse/food ordering to the phone. Native text uses Dynamic Type and system rounded numbers; the browser rendering uses the site's Gabarito and DM Sans fonts.

## Device acceptance still required

Neither watch code nor the iPhone WatchConnectivity bridge has been tested on real Apple devices in this Cloud workspace. CI compilation is a build check, not device validation. Test fresh install/pairing, no Watch installed, round start/end, both directions of score edits, viewing a different phone hole, duplicate/stale commands, disconnect/reconnect, small/large cases, VoiceOver, large text, battery use and range recovery.

The current snapshot publisher runs while the golfer UI is mounted, including a foreground heartbeat. iOS may suspend web-view JavaScript in the background. Continuous locked-phone yardages and background delivery are **not guaranteed by this implementation**; validate and extend the native location-to-watch path before claiming pocket operation. No independent Watch GPS session, complications, Smart Stack widget, HealthKit workout, watch food checkout or watch App Store release is included here.
