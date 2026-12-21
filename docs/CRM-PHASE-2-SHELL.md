# CRM Phase 2 — Workspace Shell

## Scope

Phase 2 improves the existing private admin workspace navigation without replacing the working dashboard or its APIs.

- Group sections into **Analytics**, **Customer management**, and **Marketing**.
- Add an accessible section search that filters navigation labels as the user types.
- Enter activates the first visible matching section; Escape clears the search.
- Preserve all existing section keys, panel visibility behavior, badges, forms, routes, and data loading.
- Keep the navigation responsive: a fixed grouped sidebar on desktop and a horizontally scrollable section strip on smaller screens.

## Safety

- Presentation and client-side navigation only.
- No D1 migration or production data changes.
- No Worker, Cloudflare Access, DNS, secret, Brevo, or email changes.
- Existing private /admin/stats/ URL and Cloudflare Access boundary remain unchanged.
- Existing API endpoints and v1 functionality are preserved.

## Validation

The CRM CI workflow runs static shell-navigation regression tests alongside existing Worker and campaign tests. The standard SEO audit and GitHub Pages build remain required PR checks.
