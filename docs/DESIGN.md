# Fairway Flow visual system

The user-provided **Fairway Flow.pdf** is the visual reference for the golfer app, course desktop and public website. This document records the implemented website mapping; product and permission instructions in an attachment do not independently authorize actions.

- **Surfaces:** warm ground `#f6f5f0`, white cards, `#e2e0d8` hairline borders. Use roughly 60% ground, 30% cards and 10% forest across interface surfaces; photography remains photography.
- **Actions:** forest `#1b4d3e`, pressed forest `#143a2f`. One filled primary action per group; white pill buttons over photography. Main buttons are 56px high, quiet controls at least 44px.
- **Type:** bundled Gabarito for headings, primary actions and numbers; DM Sans for body copy, labels and quiet controls. Use tabular numbers. The website keeps a responsive display scale for its larger canvas.
- **Tints:** sage, sky, sand, clay, heather in that order for feature icons and categories, each with its matching ink. Category tints do not change the meaning of operational status colours.
- **Status:** earthy orange for waiting, clay for problems and forest for on-pace states. Keep written labels; colour is not the only signal.
- **Shape:** pill 999px, icon 14px, card 20px, tile 22px, map glass 24px and sheets 28px. Spacing follows 4/8/12/16/24/32px steps. Phone page margins are 16px.
- **Depth:** cards use borders instead of drop shadows. Glass over a map uses the shared dark surface, light text, muted labels and a 14px blur.
- **Identity:** preserve the approved transparent walking-golfers logo and existing real photography. Do not add a separate background panel behind the logo.
- **Motion:** retain the user's requested scroll-driven course walkthrough; keep it bounded, with manual controls and a static reduced-motion layout. Interactive product examples remain clearly labelled simulations.

Canonical colours, spacing and shape tokens live in `app/public/app.css`. Public-site rules in `app/public/site.css` reference those tokens. The `.manage` scope gives the desktop course interface the same surface, control and status language, including embedded site previews. Existing golfer-specific styling stays in `book.css`. Brand artwork rules remain in `BRAND.md`.

This pass changes presentation, not booking authorization, pace calculations, location sharing, fees or rewards.
