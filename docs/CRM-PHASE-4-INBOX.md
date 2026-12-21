# CRM Phase 4 — Email inbox improvements

## Scope

- Add inbox search across sender, subject, and stored message preview.
- Add All incoming, Unread, and Read filters with a live result count.
- Add an access-protected thread endpoint that returns messages sharing the selected email's `thread_id`.
- Display inbound messages and CRM-sent replies together in chronological order, with direction and timestamp labels.
- Preserve existing reply behavior, unread tracking, message links, and explicit delete confirmation.

## Data and security

- No D1 migration or schema changes.
- Thread lookups use a bound parameter and include the selected message as a fallback for legacy records without a thread ID.
- Existing Cloudflare Access verification and API routing are unchanged.
- Email sending behavior is unchanged; no email is sent by loading or viewing a thread.

## Validation

- CRM regression tests cover the thread route, bound SQL lookup, inbox filters, and thread rendering.
- Existing Worker syntax, CRM tests, SEO audit, and GitHub Pages build checks remain required.

## Release

- Merge the feature PR after checks pass.
- Worker deployment is a separate production step and requires explicit approval.
- Pages deployment follows the existing main-branch workflow after merge.
