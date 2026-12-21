# CRM Phase 5 — Marketing performance

## Scope

Adds a read-only marketing performance overview to the existing Email Center.

- Summarizes campaign count, sent, delivered, unique opens, unique clicks, and aggregate open rate from the campaign records returned by the existing Brevo read-only endpoint.
- Adds local campaign search by name, subject, or campaign ID.
- Adds a local status filter.
- Keeps the per-campaign report detail view and existing campaign queue unchanged.
- Displays the last successful sync time.

## Metric definitions

Counts are summed across the campaigns returned by Brevo (currently the latest 50). Aggregate open rate is total unique opens divided by total delivered messages. These are operational roll-up figures, not deduplicated people across separate campaigns. The dashboard does not infer engagement for contacts or create new recipient segments.

## Safety

- Uses the existing authenticated GET `/admin/stats/api/email-campaigns` endpoint only.
- No new API route, D1 migration, database writes, Brevo writes, campaign creation, or email sending.
- Search and status filtering run in the browser against the already-loaded campaign report rows.
- Existing send confirmation and campaign queue flows are unchanged.

## Validation

`tests/crm-marketing-dashboard.test.mjs` checks summary aggregation, the delivered-message denominator, and local-only search/status filtering. The CRM validation workflow runs this test with the existing CRM regression suite.