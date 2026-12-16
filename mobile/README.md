# iPhone and Android apps

The same golfer app as `/play`, wrapped with [Capacitor](https://capacitorjs.com). The apps add one big thing: they keep checking you in while the phone is locked or in your pocket.

There is no second copy of the app to maintain. Change `app/public`, build again, and both apps get it. Course staff use the website.

## Status

The projects are set up and the app code is tested in a browser. **They have not been run on a real phone yet.** Walk a few holes with one before trusting the pocket check-ins.

## Build

You need Node 24 and a live server with an https address.

```sh
cd mobile
npm install
FAIRWAY_SERVER=https://your-site.com npm run android   # opens Android Studio
FAIRWAY_SERVER=https://your-site.com npm run ios       # opens Xcode, needs a Mac
```

To try it against your own computer from the Android emulator, run `npm run demo` in the main folder and use `FAIRWAY_SERVER=http://10.0.2.2:8080`. You may need to allow plain http for that test build.

GitHub also builds a test Android app on every push to `main`. Find it under **Actions**, then the latest **Check** run. Set the repository variable `FAIRWAY_SERVER` first so it has somewhere to connect.

## Before the stores

- Own the app id. `com.fairwayflow.app` is a placeholder in `capacitor.config.json`, and it is hard to change after release.
- Apple Developer account ($99 a year) and Google Play account ($25 once).
- Both stores ask why you use location in the background. The wording golfers see is in `ios/App/App/Info.plist`.
- Finish the privacy page and link it in both listings.
- Update `/get-app` on the site, which says the apps are not out yet.
