import test from "node:test";
import assert from "node:assert/strict";
import worker from "../cloudflare/uscableinternet-stats-api/worker.js";
import { authorized } from "../cloudflare/uscableinternet-stats-api/modules/shared.mjs";

const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const makeToken = (claims, header = { alg: "RS256", kid: "test-key" }) =>
  [encode(header), encode(claims), "signature"].join(".");
const validClaims = () => ({
  iss: "https://twilight-bread-9f85.cloudflareaccess.com",
  aud: "17e757229e056098262923e380cca0a0112b0a81c98df14840ba74c7c0917b02",
  email: "info@uscableinternet.com",
  exp: Math.floor(Date.now() / 1000) + 300
});

test("Access authorization rejects absent and malformed assertions without fetching keys", async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => { fetchCalls++; throw new Error("unexpected network request"); };
  try {
    assert.equal(await authorized(new Request("https://example.test")), false);
    const malformed = new Request("https://example.test", { headers: { "Cf-Access-Jwt-Assertion": "not-a-jwt" } });
    assert.equal(await authorized(malformed), false);
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Access authorization requires a finite numeric expiry and rejects expired or invalid not-before claims", async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => { fetchCalls++; throw new Error("unexpected network request"); };
  try {
    for (const exp of [undefined, "not-a-number", Date.now() / 1000 - 10]) {
      const claims = validClaims();
      if (exp === undefined) delete claims.exp;
      else claims.exp = exp;
      const request = new Request("https://example.test", { headers: { "Cf-Access-Jwt-Assertion": makeToken(claims) } });
      assert.equal(await authorized(request), false);
    }
    for (const nbf of ["invalid", Date.now() / 1000 + 60]) {
      const claims = { ...validClaims(), nbf };
      const request = new Request("https://example.test", { headers: { "Cf-Access-Jwt-Assertion": makeToken(claims) } });
      assert.equal(await authorized(request), false);
    }
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Access authorization rejects wrong identity, audience, issuer, algorithm, and missing key id before key lookup", async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => { fetchCalls++; throw new Error("unexpected network request"); };
  try {
    const invalidClaims = [
      { ...validClaims(), email: "other@example.com" },
      { ...validClaims(), aud: "wrong-audience" },
      { ...validClaims(), iss: "https://wrong.example" }
    ];
    for (const claims of invalidClaims) {
      const request = new Request("https://example.test", { headers: { "Cf-Access-Jwt-Assertion": makeToken(claims) } });
      assert.equal(await authorized(request), false);
    }
    for (const header of [{ alg: "HS256", kid: "test-key" }, { alg: "RS256" }]) {
      const request = new Request("https://example.test", { headers: { "Cf-Access-Jwt-Assertion": makeToken(validClaims(), header) } });
      assert.equal(await authorized(request), false);
    }
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("the CRM API v2 route remains behind Cloudflare Access authorization", async () => {
  const response = await worker.fetch(
    new Request("https://www.uscableinternet.com/admin/stats/api/v2/health"),
    {},
    {}
  );
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal((await response.text()), "Unauthorized");
});
