# Product preview stills

`public/previews` contains screenshots of the actual product components playing simulated days. The site sends these images in its HTML and keeps them in place until the interactive screen and its visible maps have painted. The small inline WebP thumbnails also cover image downloads and disabled JavaScript. These are product illustrations, not observations of a partner course.

Refresh the stills when the product UI changes. Capture the app content inside the device frame, without the frame itself, at desktop (1440×1050) and phone (390×844) viewport sizes. Wait for fonts, data and aerials to paint; start at the top of scrollable panels. The `-small` files use the phone layout.

| Image | Source |
| --- | --- |
| `course` | Homepage pro shop preview |
| `pro-shop`, `ranger`, `grounds`, `kitchen`, `reports` | Matching staff previews on `/courses` |
| `tee-sheet` | First course-page scroll-demo step, staff perspective |
| `golfer` | `/golfers` opening phone |
| `golfer-join` | First golfer-page scroll-demo step |
| `staff` | `/demo`, course perspective |

Export each screenshot as WebP, at up to 1600×1800 pixels, quality 85. Export a matching `.thumb.webp` at up to 220×480 pixels, quality 35. The `still-*` thumbnails come from the existing app/corner film posters and the three static feature screenshots; those fit within 180×400 pixels. Review the exports before replacing them. `site/previews.mjs` versions full images by content so a refreshed still replaces browser caches.

When checking a change, delay the course-data and image requests, view a page with JavaScript disabled, and switch staff tabs quickly. A preview should always contain either its product still or its last complete live screen. The accepted homepage walkthrough is separate and is not altered by this loading treatment.
