# CRM Worker Configuration Notes

This is a repository inventory, not a deployment guide or authorization to change Cloudflare.

## Stats/API Worker

- Source: `cloudflare/uscableinternet-stats-api/worker.js`
- Config: `cloudflare/uscableinternet-stats-api/wrangler.toml`
- Config is present in the repository.
- It declares the stats API and chat API route patterns, a D1 binding named `DB`, and a public VAPID key variable.
- The Worker source performs Cloudflare Access JWT verification for protected CRM endpoints.
- The Worker source also contains the public chat route implementation.

Do not copy account-specific identifiers, tokens, private keys, or secret values into documentation. The repository config is not proof that the current Cloudflare dashboard configuration exactly matches it.

## Collector Worker

- Source: `cloudflare/uscableinternet-collector/collector.js`
- Config: **not found in the repository at the time of this audit**.
- Source references the D1 binding `DB` and the email binding `LEAD_NOTIFY`.
- Source enforces allowed origins and a country eligibility policy, handles status/event/lead routes, writes lead and visitor data, and sends notifications.

The binding names are visible in source; actual binding IDs, routes, secret values, and deployed settings must be verified by the owner in Cloudflare. Do not invent a Wrangler config or deploy this Worker as part of Phase 0.

## Availability Worker

- Source: `cloudflare/uscableinternet-availability/worker.js`
- Config: **not found in the repository at the time of this audit**.
- Source references the `BROADBANDMAP_API_KEY` environment binding.
- Source has country and administrator-IP handling and calls the upstream BroadbandMap service.

The API key must remain a Cloudflare Worker secret. Do not add it to a Wrangler file, repository variable, frontend code, issue, or pull request. Do not alter the current allowlist or availability behavior in Phase 0.

## Deployment facts and unknowns

The repository's Pages workflow builds on pull requests and deploys after pushes to `main`. The audit did not establish how the three Workers are deployed. The owner must confirm whether the stats/API Worker, collector, and availability Worker are deployed using Wrangler CLI, dashboard paste, or Workers Builds.

Before any later Worker modularization:
- inspect the deployed Worker script and bindings with the owner;
- compare deployed settings with repository configuration;
- document routes, D1 bindings, email bindings, secrets by name only, and compatibility settings;
- preserve Cloudflare Access and all current security behavior;
- do not change secrets, routes, bindings, or deploy without explicit approval.

## Required owner confirmation

- Stats/API Worker deployment method:
- Collector Worker deployment method:
- Availability Worker deployment method:
- Whether the current GitHub repository is public:
- Any configuration drift between Cloudflare and the checked-in stats/API Wrangler file:
