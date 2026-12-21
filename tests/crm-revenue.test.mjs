import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");
const route = await read("../cloudflare/uscableinternet-stats-api/modules/crm-route.mjs");
const html = await read("../admin/stats/index.html");
const migration = await read("../cloudflare/uscableinternet-stats-api/migrations/0004_crm_revenue_tracking.sql");

test("revenue migration is additive and preserves existing leads", () => {
  assert.match(migration, /ADD COLUMN deal_value_cents INTEGER NOT NULL DEFAULT 0/i);
  assert.match(migration, /ADD COLUMN won_at TEXT/i);
  assert.match(migration, /CREATE INDEX idx_leads_status_won/i);
  assert.doesNotMatch(migration, /DROP\s+(TABLE|COLUMN)|DELETE\s+FROM|UPDATE\s+leads/i);
});

test("lead API validates dollar values and stores integer cents", () => {
  assert.match(route, /const moneyCents=value=>/);
  assert.match(route, /Math\.round\(amount\*100\)/);
  assert.match(route, /deal_value_cents/);
  assert.match(route, /Deal value must be a non-negative amount/);
});

test("revenue totals distinguish open pipeline from won deals", () => {
  assert.match(route, /status NOT IN \('won','lost'\).*pipeline_value_cents/);
  assert.match(route, /status='won'.*won_value_cents/);
  assert.match(route, /won_at=\?/);
});

test("CRM exposes deal value, pipeline and won-value metrics", () => {
  assert.match(html, /name="deal_value"/);
  assert.match(html, /id="crmPipelineValue"/);
  assert.match(html, /id="crmWonValue"/);
  assert.match(html, /money\(l\.deal_value_cents\)/);
});
