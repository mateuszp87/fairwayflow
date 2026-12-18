# Public site audit changes

- Availability cards distinguish local browser tools, simulated demonstrations and partner-pilot services. Native background tracking and field validation are explicitly pending.
- Rewards/perks removed from public copy, staff settings, golfer pace UI, engine, demo and action endpoints. Previously saved perk settings are discarded on load.
- Calculator uses course-approved starts, players, occupancy, eligible days, variable and fixed costs. Feasibility acknowledgement gates results; negative contribution is allowed. It never converts minutes saved into capacity.
- Inquiry forms use a receipt-confirmed server POST, timeout, failure recovery and duplicate-submit protection. No mailto form submission. Static forms require CONTACT_ENDPOINT; direct email remains the visible fallback until configured.
- Styles use existing site tokens and responsive layouts.

Release dependency: deploy/configure contact API and email delivery, then set CONTACT_ENDPOINT in repository Actions variables. GitHub Pages alone cannot persist a lead.
