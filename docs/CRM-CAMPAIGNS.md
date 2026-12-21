# CRM Campaign Queue — Phase 1C / 1D

## Purpose

The durable queue stores campaign content snapshots and per-recipient state independently of the existing Brevo campaign endpoint. The additive migration `0001_crm_campaign_queue.sql` was applied to the production `uscableinternet-crm` D1 database on 2026-12-21 after the owner explicitly approved that exact migration. The two tables and their indexes were verified in `sqlite_master`; no existing rows were changed and no emails were sent during the migration.

## Queue UI and API

The private Email Center now has a separate CRM campaign queue. It can save a draft from an existing consented CRM email list, snapshot up to 1,000 recipients, queue a draft for later processing, and cancel a draft or queued job. Queueing is not sending.

Routes:
- `GET /admin/stats/api/campaign-queue` — recent jobs and recipient counts.
- `POST /admin/stats/api/campaign-queue` — create a durable draft and recipient snapshot; requires `confirm_draft: true`.
- `POST /admin/stats/api/campaign-queue/:id/queue` — move a draft to queued.
- `POST /admin/stats/api/campaign-queue/:id/cancel` — cancel a draft or queued job.
- `POST /admin/stats/api/campaign-queue/:id/process` — deliberately returns `423 CAMPAIGN_SENDING_DISABLED`.

## Safety model

- The new queue endpoints never call Brevo and cannot send email.
- No cron trigger or scheduled Worker handler is added.
- Sending remains disabled until a separate owner-approved implementation and activation.
- A future processor must use bounded batches and worker leases, preserve per-recipient outcomes, and never automatically retry `uncertain` recipients.
- The existing v1 send route and Brevo campaign reporting remain unchanged in this PR.

## Validation

The CRM queue API regression test verifies that processing is disabled, state transitions require POST, and this module has no Brevo/network send path.
