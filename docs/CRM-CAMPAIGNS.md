# CRM Campaign Queue — Phases 1C–1F

## Purpose

The durable queue stores campaign content snapshots and per-recipient state independently of the existing Brevo campaign endpoint. The additive migration `0001_crm_campaign_queue.sql` was applied to the production `uscableinternet-crm` D1 database on 2026-12-21 after the owner explicitly approved that exact migration. The two tables and their indexes were verified in `sqlite_master`; no existing rows were changed and no emails were sent during the migration.

## Queue UI and API

The private Email Center has a separate CRM campaign queue. It can save a draft from an existing consented CRM email list, snapshot up to 1,000 recipients, queue a draft for later processing, and cancel a draft or queued job. Queueing is not sending.

Routes:
- `GET /admin/stats/api/campaign-queue` — recent jobs and recipient counts.
- `POST /admin/stats/api/campaign-queue` — create a durable draft and recipient snapshot; requires `confirm_draft: true`.
- `POST /admin/stats/api/campaign-queue/:id/queue` — move a draft to queued.
- `POST /admin/stats/api/campaign-queue/:id/cancel` — cancel a draft or queued job.
- `POST /admin/stats/api/campaign-queue/:id/process` — manually prepares and sends a queued campaign after `confirm_send: true` and the sending feature flag is enabled.
- `POST /admin/stats/api/campaign-queue/:id/reconcile` — read-only Brevo report check for an uncertain send; marks the CRM job complete only when Brevo confirms the full eligible recipient count was sent.

## Phase 1E processor foundation

`modules/campaign-processor.mjs` adds an isolated, not-yet-wired processor foundation:
- Claims only queued jobs using a conditional D1 update and opaque lease token.
- Reserves at most 25 recipients by default, with a hard maximum of 100.
- Uses a bounded lease (120 seconds by default; 30–600 seconds allowed).
- Requires the current lease token for lease renewal and recipient reservation.
- If a lease expires while recipients are in-flight, marks those recipients and the job `uncertain`. It never automatically retries an ambiguous recipient.
- Does not call Brevo, send email, schedule work, or change the existing `/process` disabled response.

## Phase 1F Brevo processor integration

`modules/campaign-processor.mjs` now prepares each campaign's consented CRM recipient snapshot in Brevo and creates a dedicated Brevo contact list per CRM job. It checks Brevo blocklist status before adding a contact, syncs recipients in bounded batches, creates a Brevo email campaign only after recipient preparation is complete, then requests the send once. The campaign includes an unsubscribe link.

- Processing is manual from the private Email Center; there is no scheduled sender.
- The Worker requires both `BREVO_API_KEY` and `CRM_CAMPAIGN_SENDING_ENABLED=true`. Phase 1F explicitly enables the manual action in the deployed configuration; there is still no scheduled sender, and every campaign requires `confirm_send: true` plus an in-app confirmation.
- The current Brevo Free plan limit is 300 campaign sends per day. Draft creation is capped by `BREVO_DAILY_CAMPAIGN_LIMIT` (default 300); if the daily quota was partly used by other sends, Brevo may still suspend a campaign before all recipients are reached.
- After `sendNow`, the processor reads the Brevo campaign report. It marks recipients sent only when the report status is `sent` and `globalStats.sent` covers the complete eligible snapshot. Otherwise the job becomes `uncertain`; the Email Center offers a read-only **Check Brevo status** action to reconcile after the campaign completes or is manually resumed in Brevo.
- The process endpoint requires `confirm_send: true`, and the UI asks for confirmation with the campaign name and recipient count.
- A send attempt is recorded before calling Brevo. The processor checks the campaign report after `sendNow` and marks recipients sent only if Brevo reports campaign status `sent` and the sent count covers the entire eligible snapshot. If the report is missing, queued, suspended, or partial, the job and in-flight recipients become `uncertain`; the processor will not automatically retry.
- Recipient sync failures are safe to retry because no campaign is sent until every remaining eligible recipient has been prepared.
- Migration `0002_crm_campaign_brevo_processor.sql` adds provider list/campaign IDs, send-attempt timestamp, and per-recipient provider-sync timestamp. It is additive only.

## Safety model

- The processor is connected only to a manual authenticated route; no scheduled Worker is configured.
- Sending remains disabled unless the feature flag and Brevo secret are both present, and each campaign requires a separate in-app confirmation.
- The existing v1 send route and Brevo campaign reporting remain unchanged.
- No database migration or production data change is included in Phase 1E.

## Validation

The CRM CI workflow syntax-checks the modules and runs tests for bounded limits, feature-flag defaults, per-campaign confirmation, additive migration shape, and the ambiguous-send boundary, alongside the existing CRM regression suite.

\n## Expired processing lease recovery\n\nThe campaign queue exposes lease expiry and in-flight recipient counts. When a processing lease expires, the CRM offers an explicit **Recover expired batch** action. Recovery never sends email automatically:\n\n- If neither a Brevo campaign ID nor a send-attempt timestamp exists, the job is returned to queued. Recipients whose Brevo contact sync was not recorded return to pending; successfully prepared recipients remain prepared. The owner must manually continue processing.\n- If a Brevo campaign may have been created or a send may have been attempted, in-flight recipients and the job become uncertain. The CRM blocks retry and requires Brevo review to avoid duplicate sends.\n- Recovery is conditional on the lease actually expiring and the job still being in processing state.\n