#!/usr/bin/env node
"use strict";

const fs = require("fs");
const vm = require("vm");

const source = fs.readFileSync("cloudflare/uscableinternet-availability/worker.js", "utf8");
const context = {
  module: { exports: {} },
  Response,
  URL,
  fetch: async () => new Response('{"providers":[]}', {
    status: 200,
    headers: { "Content-Type": "application/json" }
  })
};
vm.runInNewContext(
  source.replace(/^export default/m, "module.exports ="),
  context,
  { filename: "availability-worker.js" }
);
const worker = context.module.exports;
const env = { BROADBANDMAP_API_KEY: "test-key" };
let upstreamCalls = 0;
context.fetch = async () => {
  upstreamCalls++;
  return new Response('{"providers":[]}', {
    status: 200,
    headers: { "Content-Type": "application/json" }
  });
};

async function request({ country, ip = "203.0.113.10", origin = "https://uscableinternet.com", method = "GET", url = "https://uscableinternet-availability.mughals989.workers.dev/?lat=34.09&lng=-118.40" } = {}) {
  const headers = new Headers();
  if (origin !== null) headers.set("Origin", origin);
  if (ip !== null) headers.set("CF-Connecting-IP", ip);
  return worker.fetch({ method, url, headers, cf: country ? { country } : {} }, env);
}

(async () => {
  let response = await request({ country: "CA" });
  if (response.status !== 403) throw new Error("Non-US visitors must be blocked");
  if (upstreamCalls !== 0) throw new Error("Non-US request reached the Broadband Map API");

  response = await request({ country: undefined });
  if (response.status !== 403) throw new Error("Unknown country must fail closed");

  response = await request({ country: "PK", ip: "39.45.40.137" });
  if (response.status !== 200) throw new Error("Authorized admin IP should remain allowed");
  if (upstreamCalls !== 1) throw new Error("Authorized admin request did not reach upstream");

  response = await request({ country: "US" });
  if (response.status !== 200) throw new Error("US visitor should remain allowed");
  if (upstreamCalls !== 2) throw new Error("US request did not reach upstream");

  response = await request({ country: "US", origin: "https://example.com" });
  if (response.status !== 403) throw new Error("Unapproved browser origin must be blocked");

  response = await request({ country: "US", origin: null });
  if (response.status !== 403) throw new Error("Requests without a site Origin must be blocked");

  response = await request({ country: "US", method: "OPTIONS" });
  if (response.status !== 204) throw new Error("Valid CORS preflight must succeed");

  response = await request({ country: "US", method: "POST" });
  if (response.status !== 405) throw new Error("Non-GET methods must be rejected");

  response = await request({ country: "US", url: "https://uscableinternet-availability.mughals989.workers.dev/?lat=999&lng=0" });
  if (response.status !== 400) throw new Error("Invalid coordinates must be rejected");

  console.log("Availability Worker security tests passed: US-only, fail-closed, admin allowlist, CORS and input validation.");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
