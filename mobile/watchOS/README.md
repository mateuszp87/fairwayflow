# Fairway Flow Apple Watch app

The watch plays the round on its own, the way 18Birdies' watch app does, so the iPhone can stay in the bag.

## How it works

- **Its own GPS.** When a round starts, the iPhone sends the course to the watch: every hole's green outline, today's pin, the tee boxes and the bunkers and water along the hole (`app/public/watch-pack.mjs`). The watch turns its own GPS fix into the same course coordinates the phone uses and works out front, pin and back itself (`Course.green`, a port of `toGreen` in `round.mjs`).
- **Opens by itself.** Starting a round on the iPhone calls `HKHealthStore.startWatchApp` for a golf workout. The workout keeps the watch app running between shots and saves the round as a golf workout in Apple Health.
- **Scores never wait on the phone.** A score, a shot or a hole change is saved on the watch first, then sent with `transferUserInfo`, which iOS delivers even if the iPhone app is closed. The iPhone keeps the queue on disk (`WatchCompanionPlugin`) until the golfer app takes it (`takeQueued`). The newest edit of a hole wins, from either device: every score now carries the time it was saved.
- **Next tee, asked not assumed.** Walking onto the next hole's tee while the last green is behind you asks "On hole N?". Nothing moves on by itself. The arrows at the top of each page look at any other hole.
- **Start on the watch.** The courses opened lately on the iPhone (up to four) go to the watch, sorted by how far away they are. Pick one and the tees, and the round starts on the watch. The iPhone opens it as its own round, with the same id, next time it runs.
- **Pages:** yards, trouble (bunkers and water with reach and clear), score (guided: strokes, fairway, green, chips, putts), shots (mark your ball, see each shot's distance), card (the group when the phone has it), pace (from the phone), more (call the course, staff requests, messages, end round).
- **Complication:** yards to the pin and the hole number, from the app's last reading. watchOS limits how often it redraws, and an old reading clears after 20 minutes.

The phone stays the home of the round: the map, the full card, pace from the course and course messages. Plays-like and wind come from the phone when it has sent them in the last minute.

## App IDs (Drew Manley's developer team)

- iPhone `com.drewmanley.fairwayflow`, watch `com.drewmanley.fairwayflow.watchkitapp`, complication `com.drewmanley.fairwayflow.watchkitapp.shortcut`.
- Capabilities: HealthKit (iPhone and watch), App Group `group.com.drewmanley.fairwayflow` (watch and complication). Automatic signing can turn these on if the App Store Connect API key used by the Release workflow has the Admin role.

## Build on a Mac

Run `xcodegen generate` here and build FairwayFlowWatch for a watch simulator, or open `../ios/App/App.xcodeproj`, which builds the watch app with the iPhone app. CI compiles both on every push.

## Device acceptance still required

Neither watch code nor the iPhone WatchConnectivity bridge has been tested on real Apple devices in this Cloud workspace. CI compilation is a build check, not device validation. Test fresh install/pairing, no Watch installed, round start/end, both directions of score edits, viewing a different phone hole, duplicate/stale commands, disconnect/reconnect, small/large cases, VoiceOver, large text, battery use and range recovery.

Yards no longer depend on the phone: the watch measures from its own GPS during the golf workout. What still needs a real course: GPS accuracy on the wrist, battery over four hours, the next-tee ask firing at the right moment, and queued scores arriving after the phone was off.


