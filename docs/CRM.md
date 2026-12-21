# US Cable Internet CRM — Operations Runbook

**Status:** Living CRM operations runbook. This document records the current repository and production-safety boundaries; it is not authorization to change production.

## 1. Safety and release rules

- The CRM is private. Keep `/admin/stats/` and its future `/admin/stats/v2/` behind the existing Cloudflare Access policy.
- Work only on a purpose-specific branch and open a pull request to `main`.
- Never push directly to `main`, merge a PR, or deploy a Worker or Pages release on the owner's behalf.
- Do not change production D1 data, authentication, Access, WAF, DNS, Worker settings, secrets, API keys, Brevo settings, or email routing.
- Do not add paid services, paid APIs, or R2. Use existing free Cloudflare capabilities only.
- Preserve existing records and working integrations. Database evolution is additive: new tables, `ALTER TABLE ... ADD COLUMN`, and indexes only. Never drop or rename tables/columns or rewrite existing rows. Use soft deletion.
- Phase 0 is documentation and test scaffolding only. It must not change runtime behavior.

## 2. Current system map

| Component | Current responsibility | Repository notes |
| --- | --- | --- |
| GitHub Pages | Static public site and private-path CRM UI | `.github/workflows/pages-deploy.yml` builds on PRs and deploys on pushes to `main`. Merging to `main` therefore publishes the site. |
| Stats/API Worker | Access-protected dashboard API, CRM endpoints, email, chat administration and push | `cloudflare/uscableinternet-stats-api/worker.js`; a Wrangler config exists at `cloudflare/uscableinternet-stats-api/wrangler.toml`. |
| Collector Worker | Consent/country-gated visitor events and public lead intake | `cloudflare/uscableinternet-collector/collector.js`; no collector Wrangler config was present at the time of this audit. |
| Availability Worker | Broadband availability proxy | `cloudflare/uscableinternet-availability/worker.js`; no availability Wrangler config was present at the time of this audit. |
| Browser tracking | First-party consent-gated event beacon | `crm-tracking.js`. |
| Admin chat, notifications and push | Existing browser integrations | `admin-live-chat.js`, `admin-notifications.js`, `admin-push.js`, and `admin/stats/sw.js`. |
| Database | Cloudflare D1 | Database binding is referenced by the stats API and collector. Obtain the owner's read-only schema dump before documenting unknown columns or types. |
| Email | Brevo transactional/campaign integration and Cloudflare Email Routing | Preserve current behavior; no provider settings are changed in this phase. |

The stats/API Worker currently contains the Cloudflare Access JWT validation logic. Preserve it during any later modularization. The stats Worker config includes route declarations and a D1 binding. Its public VAPID key is configuration, not the private signing key; private keys and API credentials must remain Worker secrets and must never be committed.

## 3. Request and data flows

### Visitor analytics
1. The public page obtains analytics consent.
2. `crm-tracking.js` checks the collector status endpoint before starting the beacon.
3. The collector applies its country policy and accepts visitor events.
4. The dashboard reads aggregate analytics from the stats/API Worker.

Do not broaden event collection, country eligibility, or consent behavior as part of documentation work.

### Website lead intake
1. A public form submits to the collector's lead endpoint.
2. The collector validates the payload and writes the lead and activity to D1.
3. The collector attempts an administrator notification through its configured email binding and a customer confirmation through the existing email integration.

The current collector source includes an administrator notification recipient and binding reference. Treat those as existing production behavior; do not change them in Phase 0.

### CRM administration
1. The admin page is served from `/admin/stats/`.
2. Cloudflare Access protects the path in production; the stats Worker separately validates the Access JWT on protected API requests.
3. The UI calls the existing v1 API under `/admin/stats/api/` and the chat API under `/chat-api/`.

The future v2 UI must live alongside v1 at `/admin/stats/v2/`. The existing v1 API must remain operational.

## 4. Local inspection and safe validation

Use a local checkout and a feature branch. Do not run commands that target production D1 or deploy a Worker during ordinary code review.

Recommended repository checks already present in the Pages workflow include JavaScript syntax checks, provider/content audits, analytics audit, SEO audit, and a GitHub Pages build. The Phase 0 test harness adds documentation and migration-policy guard checks; it does not connect to Cloudflare or D1.

For local Phase 0 checks:

```sh
node --test tests/crm-phase0.test.mjs
node --check --input-type=module < cloudflare/uscableinternet-stats-api/worker.js
node --check --input-type=module < cloudflare/uscableinternet-collector/collector.js
node --check cloudflare/uscableinternet-availability/worker.js
```

A passing local test is not a production deployment or live D1 verification.

## 5. Database baseline

The live `uscableinternet-crm` D1 schema was inspected read-only on 2026-12-21. The seven previously undocumented core tables were verified from `sqlite_master`; see [CRM schema baseline](CRM-SCHEMA.md). The inspection selected schema metadata only and wrote zero rows.

This verified baseline may be used for code design and additive migration proposals. It does not authorize production D1 migrations or data changes. Any migration must remain additive and requires the owner's explicit approval before execution.

## 6. Worker configuration inventory

See [CRM Worker configuration notes](CRM-WORKERS.md). The existing stats API Wrangler config is documentation input only. Collector and availability Wrangler configs were not found in the repository during this audit.

Do not create or apply production Worker configuration, bind resources, change routes, set secrets, or deploy Workers without the owner's explicit approval.

## 7. Phase roadmap and approval gates

| Phase | Scope | Gate |
| --- | --- | --- |
| 0 — Foundations | Runbook, schema documentation, Worker config documentation, test harness and CI checks | Current PR only; no behavior changes |
| 1 — Worker | Modularize with parity, v2 API skeleton, performance/defect fixes | Separate approval after Phase 0 |
| 2 — Shell | New v2 UI shell, routing and responsive navigation | Separate approval |
| 3 — Leads | Lead views, pipeline, profiles, tasks, duplicates, export and trash | Separate approval |
| 4 — Inbox | Unified email/chat inbox and lead linking | Separate approval |
| 5 — Marketing | Consent ledger, templates, campaigns and attribution | Separate approval |
| 6 — Revenue | Deals, commissions and reporting | Confirm fields before implementation |
| 7 — Automation | Rules, cron, reminders, push fixes, throttling and Turnstile | Cloudflare changes require explicit approval |
| 8 — Cutover | Hardening and legacy retirement plan | Explicit approval; no automatic cutover |

After each PR, stop and wait for the owner. Never start the next phase automatically.

## 8. Owner inputs still required

1. Confirm how the stats/API Worker is deployed today: Wrangler CLI, dashboard paste, or Workers Builds.
2. Review the verified live schema baseline in `docs/CRM-SCHEMA.md`; no customer data was exported.
3. Confirm whether the GitHub repository is public.
4. Confirm whether a staging D1 database is available only if a later phase needs isolated integration testing; creating one requires approval.

## 9. Phase 0 change boundary (historical)

Phase 0 PR #348 was limited to documentation, isolated test files, and non-production CI checks. Later phases may propose runtime changes only in separate, reviewed PRs.

The ongoing production boundary remains: no production D1 writes or migrations, Worker deployments, Pages deployments, Worker configuration changes, secrets, Access/WAF/DNS changes, Brevo setting changes, or production data changes without the owner's explicit approval.
