# CRM Phase 6 — Revenue tracking

## Scope
- Adds an optional USD deal value to each lead, stored as integer cents.
- Records a won date when a lead moves into the Won stage; clears it if the lead is moved out of Won.
- Shows per-lead deal values and CRM totals for open pipeline value and won deal value.
- Pipeline value excludes Won and Lost leads; won value includes only active Won leads.
- Existing lead imports continue to default to $0 until a value is entered.

## Metric meaning
These figures are CRM deal values, not verified cash receipts, provider commissions, AdSense earnings, or bank deposits. They reflect values entered by the CRM operator. No probability weighting is applied.

## Data safety
- Migration `0004_crm_revenue_tracking.sql` adds `deal_value_cents` with a zero default, `won_at`, and one supporting index.
- No existing lead, activity, task, or customer data is deleted or rewritten.
- No new external integrations, payments, or customer notifications.
- Production migration and Worker deployment are separate approval steps after merge.

## Validation
`tests/crm-revenue.test.mjs` checks additive schema, cents validation, pipeline/won aggregation, and CRM controls.
