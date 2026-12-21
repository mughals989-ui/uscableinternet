# CRM Database Schema — Baseline and Migration Policy

## Status

**Incomplete pending the owner's read-only live D1 schema dump.** This document intentionally does not guess column definitions.

The approved audit identifies twelve tables referenced by the application:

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

The audit reports that six tables have creation SQL in the repository and seven core tables do not. The seven missing definitions are:

- `leads`
- `lead_activity`
- `tasks`
- `email_lists`
- `email_list_contacts`
- `visitor_sessions`
- `visitor_events`

The migration inventory and exact table definitions must be reconciled against the supplied dump before the baseline is considered complete. Do not assume that a table's use in Worker SQL proves its complete schema.

## Required baseline source

The owner will provide the output of a read-only schema-only D1 inspection for the production database. The dump must not include application rows or personal data.

Until the dump is reviewed:
- Do not create `0000_baseline_schema.sql`.
- Do not infer column types, nullability, defaults, primary keys, foreign keys, unique constraints, or indexes.
- Do not create migrations that depend on unknown columns.
- Do not run any D1 command against production.

## Additive-only policy

All future migrations must follow these rules:

1. New tables are allowed.
2. `ALTER TABLE ... ADD COLUMN` is allowed after the exact existing table definition is verified.
3. New indexes are allowed after query patterns and existing indexes are checked.
4. Never use `DROP TABLE`, `DROP COLUMN`, table/column renames, destructive rebuilds, or data-rewrite migrations.
5. Preserve all existing rows and integrations.
6. Replace permanent deletion with a nullable soft-delete marker and restore/trash workflow.
7. Backfills must be separate, idempotent, bounded, and reviewed.
8. Production migration execution requires the owner's explicit approval.

## Proposed future additions

The approved blueprint proposes new tables for pipeline stages, tags, lead-tag relationships, email templates, canned replies, deals, automations and run logs, users, saved views, settings, audit logs, daily rollups, consent records, and notifications.

These are proposals, not implemented schema. Their exact definitions, indexes, relationships, retention rules, and migration order must be designed only after the baseline dump is available and each phase is approved.

## Review checklist for every migration

- [ ] Existing schema was inspected; no guessed columns or types.
- [ ] SQL is additive only.
- [ ] No existing rows are deleted, renamed, or rewritten.
- [ ] Indexes are justified by actual query patterns.
- [ ] Migration is safe to retry or has a documented idempotency strategy.
- [ ] Rollback note explains the safe forward-recovery path; no destructive rollback is proposed.
- [ ] Tests cover the new schema behavior without touching production.
- [ ] Owner explicitly approves any production execution.
