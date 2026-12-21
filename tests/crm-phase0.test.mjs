import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("CRM runbook records the private, no-deploy and approval boundaries", async () => {
  const doc = await read("../docs/CRM.md");
  for (const phrase of [
    "Never push directly to",
    "Never",
    "Phase 0 is documentation and test scaffolding only",
    "Cloudflare Access",
    "/admin/stats/v2/",
    "owner's explicit approval"
  ]) assert.ok(doc.includes(phrase), `runbook missing required rule: ${phrase}`);
});

test("schema documentation records the verified live baseline and additive-only policy", async () => {
  const doc = await read("../docs/CRM-SCHEMA.md");
  assert.match(doc, /Verified read-only against the live Cloudflare D1 database/);
  for (const table of [
    "leads", "lead_activity", "tasks", "email_lists",
    "email_list_contacts", "visitor_sessions", "visitor_events"
  ]) assert.ok(doc.includes(`\`${table}\``), `missing verified schema table: ${table}`);
  assert.match(doc, /CREATE TABLE leads/);
  assert.match(doc, /No customer records were selected or exported/);
  assert.match(doc, /Never use `DROP TABLE`/);
});

test("Worker inventory documents missing collector and availability configs", async () => {
  const doc = await read("../docs/CRM-WORKERS.md");
  assert.match(doc, /uscableinternet-stats-api\/wrangler\.toml/);
  assert.match(doc, /Collector Worker[\s\S]*?not found in the repository/);
  assert.match(doc, /Availability Worker[\s\S]*?not found in the repository/);
  assert.match(doc, /BROADBANDMAP_API_KEY/);
  assert.match(doc, /LEAD_NOTIFY/);
});

test("Phase 0 documentation does not authorize runtime or production changes", async () => {
  const [runbook, schema, workers] = await Promise.all([
    read("../docs/CRM.md"), read("../docs/CRM-SCHEMA.md"), read("../docs/CRM-WORKERS.md")
  ]);
  const combined = runbook + schema + workers;
  assert.match(combined, /Production migration execution requires the owner's explicit approval/);
  assert.match(combined, /does not authorize production D1 migrations or data changes/);
  assert.match(combined, /Never push directly to `main`, merge a PR, or deploy/i, "runbook must prohibit owner-side deployment by the assistant");
});
