# CRM Database Schema — Verified Live Baseline

## Status

**Verified read-only against the live Cloudflare D1 database** `uscableinternet-crm` on 2026-12-21.

The inspection queried `sqlite_master` for table and index definitions only. It read schema metadata and wrote zero rows. No customer records were selected or exported, and no database changes were made.

The database contains these 19 application tables:

- `leads`
- `lead_activity`
- `tasks`
- `email_logs`
- `email_messages`
- `email_lists`
- `email_list_contacts`
- `chat_conversations`
- `chat_messages`
- `push_subscriptions`
- `visitor_sessions`
- `visitor_events`
- `historical_daily_metrics`
- `historical_ga4_channels`
- `historical_ga4_countries`
- `historical_import_meta`
- `historical_page_metrics`
- `historical_search_pages`
- `historical_search_queries`

Cloudflare's internal `_cf_KV` and SQLite's `sqlite_sequence` were also present. Existing indexes were inspected, including lead-status, task-due, email-list, inbox/thread, visitor-event and visitor-session indexes.

## Previously undocumented table definitions — verified live DDL

These seven definitions were missing from the repository baseline and have now been confirmed from the live database:

```sql
CREATE TABLE leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT, phone TEXT, source TEXT,
  status TEXT NOT NULL DEFAULT 'new', notes TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, company TEXT, priority TEXT NOT NULL DEFAULT 'normal',
  follow_up_at TEXT, email_consent INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE lead_activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT, lead_id INTEGER NOT NULL, activity_type TEXT NOT NULL,
  details TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(lead_id) REFERENCES leads(id)
);
CREATE TABLE tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, lead_id INTEGER, title TEXT NOT NULL, due_at TEXT,
  status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT, FOREIGN KEY(lead_id) REFERENCES leads(id)
);
CREATE TABLE email_lists (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  brevo_list_id INTEGER, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE email_list_contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, list_id INTEGER NOT NULL REFERENCES email_lists(id) ON DELETE CASCADE,
  email TEXT NOT NULL COLLATE NOCASE, name TEXT, consent_source TEXT NOT NULL DEFAULT 'CSV import',
  added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(list_id, email)
);
CREATE TABLE visitor_sessions (
  session_id TEXT PRIMARY KEY, first_seen TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, current_path TEXT,
  page_views INTEGER NOT NULL DEFAULT 0, city TEXT, region TEXT, postal_code TEXT
);
CREATE TABLE visitor_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL, event_type TEXT NOT NULL,
  page_path TEXT NOT NULL, referrer_host TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

Relevant verified indexes include `idx_leads_status`, `idx_lead_activity_lead`, `idx_tasks_due`, `idx_email_list_contacts_list`, visitor-event indexes and visitor-session indexes.

## Campaign queue tables — migration 0001 applied

Migration `0001_crm_campaign_queue.sql` was applied to the production D1 database after explicit approval and read-only verification. It adds two tables:

- `crm_campaign_jobs`: campaign content snapshot, lifecycle status, counts, scheduling time, and worker lease.
- `crm_campaign_recipients`: per-recipient state, unique job/email identity, attempt timestamps, provider message reference, and error details.

The schema explicitly models `uncertain` outcomes. If a send request may have reached Brevo but no definitive response was received, the processing layer must not automatically retry it.

## Proposed Phase 1F provider columns — migration 0002

`0002_crm_campaign_brevo_processor.sql` is an additive migration that adds `provider_list_id`, `provider_campaign_id`, `send_attempted_at`, and per-recipient `provider_synced_at`, plus a provider-sync lookup index. It does not rewrite or delete existing rows. It remains unapplied until the Phase 1F PR is merged and the exact migration is approved/executed.

## Migration and data-safety policy

1. New tables are allowed.
2. `ALTER TABLE ... ADD COLUMN` is allowed only after the exact existing definition is verified.
3. New indexes are allowed after query patterns and existing indexes are checked.
4. Never use `DROP TABLE`, `DROP COLUMN`, table/column renames, destructive rebuilds, or data-rewrite migrations.
5. Preserve all existing rows and integrations.
6. Use soft deletion for future user-facing deletion workflows.
7. Backfills must be separate, idempotent, bounded, and reviewed.
8. Production migration execution requires the owner's explicit approval.

## Review checklist for every migration

- [ ] Existing schema was inspected; no guessed columns or types.
- [ ] SQL is additive only.
- [ ] No existing rows are deleted, renamed, or rewritten.
- [ ] Indexes are justified by actual query patterns.
- [ ] Migration is safe to retry or has a documented idempotency strategy.
- [ ] Rollback note explains the safe forward-recovery path; no destructive rollback is proposed.
- [ ] Tests cover new schema behavior without touching production.
- [ ] Owner explicitly approves any production execution.
