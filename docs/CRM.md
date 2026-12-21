# US Cable Internet CRM — Operations Runbook

**Status:** Living CRM operations runbook. This document records the current repository and production-safety boundaries; it is not authorization to change production.

## 1. Safety and release rules

- The CRM is private. Keep `/admin/stats/` and future v2 routes behind the existing Cloudflare Access policy.
- Work only on a purpose-specific branch and open a pull request to `main`.
- Do not push directly to `main`, or deploy a Worker or Pages release without explicit owner approval.
- Do not change production D1 data, authentication, Access, WAF, DNS, Worker settings, secrets, API keys, Brevo settings, or email routing without explicit approval.
- Do not add paid services, paid APIs, or R2. Use existing free Cloudflare capabilities only.
- Preserve existing records and working integrations. Database evolution is additive only; never drop/rename tables or columns or rewrite existing rows.

## 2. Current system map

| Component | Responsibility | Repository source |
| --- | --- | --- |
| GitHub Pages | Static public site and CRM UI | `.github/workflows/pages-deploy.yml` |
| Stats/API Worker | Access-protected CRM API, email, chat and push | `cloudflare/uscableinternet-stats-api/worker.js` |
| Collector Worker | Consent/country-gated events and lead intake | `cloudflare/uscableinternet-collector/collector.js` |
| Availability Worker | Broadband availability proxy | `cloudflare/uscableinternet-availability/worker.js` |
| Database | CRM records | Cloudflare D1 binding `DB` |
| Email | Brevo and Cloudflare Email Routing | Existing integrations; preserve behavior |

Preserve Cloudflare Access JWT validation, existing routes, D1 bindings, and all current public-site security behavior.

## 3. Safe validation

Use a local checkout and feature branch. Do not run production D1 commands or deploy a Worker during ordinary code review. CI checks syntax and runs CRM regression tests; these do not connect to Cloudflare or D1.

## 4. Database baseline and migrations

The live `uscableinternet-crm` schema was inspected read-only on 2026-12-21. See [CRM schema baseline](CRM-SCHEMA.md). That inspection selected schema metadata only and wrote zero rows.

PR #352 proposes a campaign queue migration documented in [CRM Campaign Queue](CRM-CAMPAIGNS.md). The migration is not applied. Any production D1 migration requires the owner's explicit approval.

## 5. Campaign sending safety

The current v1 campaign endpoint still uses its existing synchronous send flow. The proposed campaign queue tables do not alter it. Future processing must use bounded batches, leases, per-recipient state, and an explicit `uncertain` state for ambiguous provider outcomes. It must never automatically resend an uncertain recipient.

## 6. Approval boundaries

No production D1 writes or migrations, Worker deployments, Pages deployments, Worker configuration changes, secrets, Access/WAF/DNS changes, Brevo setting changes, or production data changes without explicit approval.
