# Claude Code project guide

This repository powers US Cable Internet (uscableinternet.com), a US-customer-facing static website and its private CRM.

## Project map

- Public website: static HTML generated and published with GitHub Pages.
- Private CRM interface: `admin/stats/index.html`.
- CRM backend: Cloudflare Worker at `cloudflare/uscableinternet-stats-api/worker.js`.
- Worker configuration: `cloudflare/uscableinternet-stats-api/wrangler.toml`.
- CRM data: Cloudflare D1 database bound to the Worker as `DB`.
- Website and CRM source are in the same repository; do not treat the private CRM as a separate WordPress site.

## Required working method

1. Start by inspecting the relevant code, related API routes, existing tests, and recent Git history. Do not assume an endpoint, database column, or UI behavior exists.
2. For every change, create a new descriptive branch from the current `main`. Never commit or push directly to `main`.
3. Prefer the smallest complete change. Avoid broad rewrites, duplicate controls, duplicate event listeners, and unrelated formatting changes.
4. Open a pull request with a plain-language summary, files changed, risks, and QA results. Do not merge or deploy without the owner's explicit approval.
5. For large or security-sensitive work, explain the proposed change and risks before editing.
6. After implementation, report exactly what changed, what was tested, what remains unverified, and the PR link.

## Production and security boundaries

The owner authorizes Claude to work as a full developer, but production-impacting and security-sensitive actions still require explicit approval.

- Do not change authentication, authorization, session handling, access rules, secrets, API keys, Cloudflare Access, WAF, firewall rules, rate limits, CORS, DNS, Worker routes, or production bindings without first explaining the exact change and receiving approval.
- Do not weaken or bypass the existing private CRM authentication.
- Do not expose private CRM data, visitor data, lead records, email contents, or credentials in public pages, logs, commits, screenshots, or pull-request descriptions.
- Never place secrets in source code, `CLAUDE.md`, `.mcp.json`, Git history, or client-side JavaScript. Use the appropriate secret store and ask the owner to enter credentials directly in the provider's secure UI.
- Do not run destructive database migrations, bulk updates/deletes, or production data imports without explicit approval and a rollback plan.
- Do not send emails, bulk messages, or campaigns without explicit approval of the recipients and message.
- Do not deploy a Worker or change production Cloudflare resources without approval, even if the code change itself is approved.
- Prefer read-only inspection of production resources. Use local or preview environments for testing whenever possible.

## CRM implementation rules

- Keep the existing CRM authentication and API authorization checks intact.
- Before changing the CRM UI, trace its existing navigation, panels, data loading, event listeners, and responsive behavior. Keep one source of truth for each control.
- Before changing a Worker route, inspect its current request validation, authentication gate, D1 queries, and error handling.
- Preserve existing D1 tables and columns unless a migration is necessary and approved. Make migrations backward-compatible where practical.
- Keep email sending behind the existing review/confirmation flow and preserve the configured sender identity `info@uscableinternet.com`.
- Do not add an OpenAI API dependency or paid AI service unless the owner explicitly changes that requirement.
- Keep CRM-only HTML out of shared public-site chrome generation. The shared chrome sync script is intentionally configured to skip admin pages.

## Website, analytics, and content constraints

- The website targets customers in the United States. Do not add Pakistan-targeted customer content.
- Prefer official provider websites and verified provider information. Never invent prices, promotions, availability, or provider coverage.
- Preserve disclosures that availability is an area-level estimate rather than an exact-address guarantee.
- Preserve the current GA4 Measurement ID `G-ZPV8JCZYVZ` and existing events: `address_check_start`, `address_check_submit`, `address_check_results`, `provider_click`, and `phone_click`. Do not restore the retired Measurement ID `G-5VCZGZE76Q`.
- Organic search is the priority. Do not make Google Ads changes.
- Avoid affiliate links unless the owner specifically approves them.

## Required QA before requesting merge

- Run `python3 scripts/seo-audit.py` and resolve all errors; target zero errors.
- Run the repository's GitHub Pages/Jekyll build and relevant validation scripts. Use the exact workflow commands already defined in `.github/workflows`; do not invent replacement build steps.
- For CRM UI changes, check for duplicate IDs, duplicate command panels/listeners, broken tab navigation, console errors, and responsive layout regressions.
- For Worker changes, validate authentication remains enforced on private API routes and test input validation and error paths.
- State clearly when a test could not be run locally and rely on the pull-request checks rather than claiming it passed.

## Claude integrations

- Use the GitHub connection authorized by the owner only for this repository. Work on branches and pull requests; never use direct pushes to `main`.
- Cloudflare's official remote MCP endpoint is `https://mcp.cloudflare.com/mcp`. Connect through Claude's MCP/connector settings and complete Cloudflare OAuth yourself. Grant only the account permissions needed for the task. Prefer read-only permissions initially; request approval before granting or using write permissions for production changes.
- Do not store GitHub or Cloudflare credentials in this repository. Never ask the owner to paste tokens into chat.
