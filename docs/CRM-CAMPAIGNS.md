# CRM Campaign Queue — Phases 1C–1E

## Purpose

The durable queue stores campaign content snapshots and per-recipient state independently of the existing Brevo campaign endpoint. The additive migration `0001_crm_campaign_queue.sql` was applied to the production `uscableinternet-crm` D1 database on 2026-12-21 after the owner explicitly approved that exact migration. The two tables and their indexes were verified in `sqlite_master`; no existing rows were changed and no emails were sent during the migration.

## Queue UI and API

The private Email Center has a separate CRM campaign queue. It can save a draft from an existing consented CRM email list, snapshot up to 1,000 recipients, queue a draft for later processing, and cancel a draft or queued job. Queueing is not sending.

Routes:
- `GET /admin/stats/api/campaign-queue` — recent jobs and recipient counts.
- `POST /admin/stats/api/campaign-queue` — create a durable draft and recipient snapshot; requires `confirm_draft: true`.
- `POST /admin/stats/api/campaign-queue/:id/queue` — move a draft to queued.
- `POST /admin/stats/api/campaign-queue/:id/cancel` — cancel a draft or queued job.
- `POST /admin/stats/api/campaign-queue/:id/process` — deliberately returns `423 CAMPAIGN_SENDING_DISABLED`.

## Phase 1E processor foundation

`modules/campaign-processor.mjs` adds an isolated, not-yet-wired processor foundation:
- Claims only queued jobs using a conditional D1 update and opaque lease token.
- Reserves at most 25 recipients by default, with a hard maximum of 100.
- Uses a bounded lease (120 seconds by default; 30–600 seconds allowed).
- Requires the current lease token for lease renewal and recipient reservation.
- If a lease expires while recipients are in-flight, marks those recipients and the job `uncertain`. It never automatically retries an ambiguous recipient.
- Does not call Brevo, send email, schedule work, or change the existing `/process` disabled response.

## Safety model

- The processor module is not connected to an HTTP route or scheduled Worker.
- The new queue endpoints and processor foundation have no provider send path.
- Actual sending remains disabled pending a separate owner-approved implementation and activation.
- The existing v1 send route and Brevo campaign reporting remain unchanged.
- No database migration or production data change is included in Phase 1E.

## Validation

The CRM CI workflow syntax-checks the new module and runs its unit tests for bounded limits, input validation, and the no-send boundary, alongside the existing CRM regression suite.
