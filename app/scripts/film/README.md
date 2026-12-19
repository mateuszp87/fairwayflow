# Course to golfer product film

The capture scene imports the real `Manage`, `Golfer`, `GolfMap` and `Day` components. It shares one seeded simulated round and follows a group approaching hole 6. The hole mask and all app UI are rendered by production components, not redrawn for the film. Only the presentation frame, camera transition and marketing titles belong to the studio.

Build the current site to a temporary directory. Copy studio.html and studio.mjs there, appending the build's `?v=` value to the studio's imports so it shares the production Preact runtime. Serve that directory over localhost. With Playwright and Chromium, record the 1440×900 studio after its fonts and aerials load, call `window.film.play()`, and keep the returned duration. Trim the preroll and encode H.264/yuv420p with faststart; output `app/public/film/course-to-golfer.mp4`. Export a course-view frame as `course-to-golfer.webp`.

The film includes the simulation disclosure and map attribution. Review course, transition and phone frames before replacing the published assets. No external account or live golfer data is used. The marketing site lazily loads the film near the viewport, supports pause/fullscreen, and leaves the poster static for reduced motion or data saving until a user presses Play.

Automated capture: `node app/scripts/film/capture.cjs <built-site-folder> http://127.0.0.1:<port>`. `PLAYWRIGHT_MODULE` can point to an existing Playwright module; `CHROMIUM_PATH` can select an installed Chromium binary. The script versions studio imports, records the shared round, exports review frames and encodes the video/poster. Start the local static server first. Review the exported frames and transition before committing regenerated media.
