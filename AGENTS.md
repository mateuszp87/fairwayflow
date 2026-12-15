# Shared project instructions

- Product: Fairway Flow, a course-funded golfer companion and operations console. Rewards, wallets and blockchain are removed from product scope. Paid express sessions, pace tiers and priority skipping are also excluded.
- Preserve existing course data, licensed media, attribution and other contributors' work.
- Work on a feature branch and open a pull request. Do not force-push or overwrite shared changes.
- Serve `dist/`. New connected workflow: `round.html`, `session-app.js`, `session-model.js`, `platform.css`.
- Keep simulated observations distinct from real device location. No invented production functionality, validated forecasts, financial benefits or authenticated access.
- Waiting and stale observations must not produce catch-up penalties or automatic financial consequences.
- Never persist device coordinates in browser storage or upload them without an implemented consented service and access controls. The tracking lab uses memory only.
- Run `npm test` and `npm run check` for relevant application changes. Add meaningful tests for state transitions, validation and boundary conditions.
- Follow docs/DATA_CONTRACTS.md before changing the shared model. Keep docs and routes current.
- No secrets, keys, customer names or real tee sheets in commits. Demo CSV is anonymous.
- Publishing requires the exact pushed source state and preserved Site audience. One contributor owns a release.
