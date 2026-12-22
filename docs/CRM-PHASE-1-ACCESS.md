# CRM Phase 1 — Access boundary hardening

## Scope

This Phase 1 increment hardens the existing Cloudflare Access JWT validation used by the private CRM Stats/API Worker. It builds on the modular Worker and API v2 foundation already present on `main`.

- Require a non-empty JWT key identifier and the expected RS256 algorithm.
- Require a finite numeric expiration claim and reject expired tokens.
- If a not-before claim is supplied, require a finite numeric value and reject tokens that are not yet valid.
- Continue requiring the configured Cloudflare Access issuer, audience, and owner email.
- Preserve signature verification against the Cloudflare Access JWKS endpoint.
- Add regression tests for missing/malformed assertions, invalid claims, and the API v2 authorization boundary.

## Safety and compatibility

- No Cloudflare Access policy, issuer, audience, allowed email, WAF, DNS, route, Worker binding, or secret is changed.
- No D1 schema, customer data, Brevo settings, or email behavior is changed.
- No public chat route or existing v1 API behavior is changed.
- The existing Worker continues to fail closed with HTTP 401 for requests without a valid Access assertion.
- No production deployment is included. Merge and deployment remain separate approval gates.

## Validation

The CRM PR workflow runs the new Access regression tests together with the existing CRM Worker, campaign, and interface regression suite, plus Worker syntax checks.
