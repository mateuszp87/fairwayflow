# Course to golfer product film

The capture scene imports the production `Manage`, `Golfer`, `GolfMap` and `Day` components. It shares one seeded simulated round and follows a group at hole 6. The hole mask and app controls come from those components; only the presentation frame, camera transition and marketing titles belong to the studio. No external account or live golfer data is used.

Build the current site into a temporary directory and serve it over localhost. Run `node app/scripts/film/capture.cjs <built-site-folder> http://127.0.0.1:<port>`. The script versions studio imports and adds a camera bridge only to the temporary built copy of `map.mjs`; the shipped app renderer is unchanged. `PLAYWRIGHT_MODULE` and `CHROMIUM_PATH` can select existing Playwright and Chromium installations. FFmpeg is required for encoding.

Capture uses a deterministic clock, 30 frames per second and lossless PNG screenshots at 2880×1800. A single H.264 encode produces the 2560×1600 film with faststart. There is no lossy screen-recording intermediate. The 25-second sequence contains 10 seconds of real-time course activity, a 5.8-second camera move, a 1.2-second phone-frame reveal after the camera has settled, and 8 seconds of golfer UI. Group movement stays at 1× speed.

One production-rendered map stays visible throughout. The camera interpolates actual desktop and golfer poses, including CSS zoom, logarithmic scale and shortest-path rotation. The rest of the course darkens as the viewport becomes the phone map. Controls fade over the stationary map without swapping canvases. Tee and green registration must stay within half a pixel.

The capture directory retains course/golfer review PNGs and metrics for camera position, mask, reveal, simulation speed and registration error. Frame sequences are removed after successful encoding unless `FILM_KEEP_FRAMES=1` is set. Review the encoded course, transition and phone frames before committing regenerated media. The public video and poster are replaced only after encoding succeeds.

The website lazily loads the film near the viewport, supports pause and fullscreen, and leaves the poster static for reduced motion or data saving until Play is pressed. The build hash includes the movie and poster, and versions both URLs so refreshed media replaces cached playback. The film retains its simulation disclosure and map attribution.
