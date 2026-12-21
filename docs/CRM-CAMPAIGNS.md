# CRM Campaign Queue — Phase 1C

## Purpose

This migration proposes durable state for campaign jobs and per-recipient outcomes. It is additive and uses the verified existing `email_lists` table. It does not change the current campaign-send endpoint or send any email.

## Safety model

- A job moves through draft, queued, processing, and a terminal state.
- Each recipient has an independent state and a unique (job, email) constraint.
- Worker leases are represented by a token and expiry so concurrent scheduled invocations can coordinate.
- A request that may have reached Brevo but whose outcome cannot be confirmed must be marked `uncertain`. It must not be automatically retried.
- A later processing PR must reconcile uncertain recipients against Brevo before any manual retry.
- The database records the start of a send attempt separately from confirmed delivery acceptance.
- Existing v1 campaign behavior remains unchanged until a separately reviewed integration PR.

## Migration

`cloudflare/uscableinternet-stats-api/migrations/0001_crm_campaign_queue.sql` creates two tables and two indexes using `IF NOT EXISTS`. It has not been applied to any database. Production execution requires explicit owner approval.

## Validation

The migration test checks additive-only DDL, idempotent table creation, unique recipient identity, lease fields, and explicit uncertain states.
