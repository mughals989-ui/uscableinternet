# CRM Phase 7: notification automation and free-tier efficiency

## Scope
- Fix Web Push base64url encoding so literal plus and slash characters are converted to URL-safe characters.
- Deliver email and visitor-chat push notifications with the Cloudflare Worker execution context's `waitUntil`, keeping delivery outside the request/Email handler's critical response path.
- Bound push fan-out to ten concurrent endpoints and remove expired subscriptions in D1 batches of at most 50.
- Replace the browser notification script's two list requests every 15 seconds with one authenticated v2 counters request every 60 seconds, only while the dashboard tab is visible.
- Preserve the existing v1 API, CRM UI, subscription records, and push test action.

## Files
- `admin-notifications.js`
- `cloudflare/uscableinternet-stats-api/modules/push.mjs`
- `cloudflare/uscableinternet-stats-api/modules/chat.mjs`
- `cloudflare/uscableinternet-stats-api/worker.js`
- `tests/crm-phase-7-automation.test.mjs`
- `.github/workflows/crm-phase0-checks.yml`

## Data and migration
No migration. No D1 schema or customer data changes. Expired push subscriptions continue to be removed, now in bounded batches.

## Safety and limits
- No scheduled jobs, background campaign sends, Brevo changes, secrets, Cloudflare settings, or paid services.
- Push delivery is bounded to batches of ten concurrent endpoint requests; expired endpoint cleanup uses D1 batches of 50.
- The browser makes one lightweight aggregate request per minute while visible and stops polling when hidden.
- Existing access control and v1 endpoints are unchanged.

## Validation
Run the CRM workflow tests and Worker syntax checks. No UI markup changed, so no screenshot is required.

## Rollback
Revert this PR. There is no database migration to roll back. Existing push subscriptions and CRM records remain intact.

## Production steps
After review and merge approval, deploy the Worker and Pages assets separately. No production deployment is performed by this PR.
