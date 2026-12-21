# CRM Phase 8 — inbound email reliability

## Scope
Fix two defects in the Cloudflare email-ingestion path without changing CRM routes, D1 schema, customer records, email sending, or provider configuration.

## Changes
- Correct whitespace escaping in the RFC-style header readers used by the Worker and MIME parser. Header values such as Subject, Content-Type, transfer encoding, and reply headers can now be read after the colon.
- Export and import the existing HTML-to-text helper so HTML-only inbound messages are converted to readable text rather than throwing a ReferenceError.
- Add regression coverage for multipart plain-text messages, HTML-only message conversion with links, the Worker helper import, and header-regex escaping.

## Safety
- No D1 migration or data rewrite.
- No changes to Brevo sending, campaign queue behavior, push delivery, Cloudflare bindings, secrets, Access, DNS, or production settings.
- No email is sent by these changes.

## Validation
The existing CRM validation workflow runs `tests/crm-phase-7-automation.test.mjs` and Worker/module syntax checks. The new tests exercise plain-text and HTML email parsing.

## Rollback
Revert this PR's code and test changes. No database rollback is required.
