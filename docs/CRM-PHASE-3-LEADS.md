# CRM Phase 3 — Lead archive and restore

## Scope

- Lead list defaults to active records.
- Add Active, Archived, and All lead filters alongside the existing search and stage filters.
- The existing Archive action becomes reversible and retains the lead, activity history, and tasks.
- Restore archived leads from the archived list.
- Archive and restore actions are written to the lead activity timeline.
- Lead summary KPIs count active leads only.

## Data migration

Migration `0003_crm_lead_archive.sql` adds nullable `leads.archived_at` and an index on `(archived_at, status)`. It does not delete, rewrite, or backfill existing records. Existing leads remain active because the new column is NULL.

## Deployment order

1. Merge this PR after all checks pass.
2. Apply the exact additive D1 migration to production.
3. Deploy the Worker version that reads and writes `archived_at`.
4. Confirm active/archive/restore behavior through the access-protected CRM.

Do not deploy the Worker before applying the migration: the updated lead query expects the new column.

## Safety and rollback

- No records are physically deleted by the lead Archive action.
- Existing activity and task rows remain attached to their lead.
- Restore clears `archived_at`; both transitions add an activity event.
- No Brevo sends, email changes, Cloudflare Access changes, or Pages content outside the CRM dashboard.
- Roll back the Worker/UI code if needed. Keep the additive column and index in place; do not drop them or rewrite data.
