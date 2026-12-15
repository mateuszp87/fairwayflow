# Working together

1. Fetch current `main`, then create a feature branch. Assign ownership before touching shared UI/model files.
2. Agree on data contracts before changing both interfaces. Use anonymous fixtures.
3. Run `npm test` and `npm run check`. Check golfer join/report, staff review, messages, logbook, import, settings, stale/wait suppression and end-session flows.
4. Open a PR explaining the user-visible result, validation and production limits. Review before merging.
5. Designate one person to publish the exact merged source. GitHub and Sites publication are separate.

Suggested workstreams: golfer UI and device enrollment; staff console and incidents; shared backend and identity; pilot instrumentation. Avoid editing the same files concurrently. Resolve conflicts by preserving both contributors' intent, never by blindly selecting one side.

Report defects with route, device, actions, expected/actual result and whether the data is simulated or real. Do not attach precise personal locations or secrets to public issues.
