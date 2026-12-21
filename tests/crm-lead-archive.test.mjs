import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const route = await readFile(new URL("../cloudflare/uscableinternet-stats-api/modules/crm-route.mjs", import.meta.url), "utf8");
const html = await readFile(new URL("../admin/stats/index.html", import.meta.url), "utf8");
const migration = await readFile(new URL("../cloudflare/uscableinternet-stats-api/migrations/0003_crm_lead_archive.sql", import.meta.url), "utf8");

test("lead archive migration is additive and indexed", () => {
  assert.match(migration, /ALTER TABLE leads ADD COLUMN archived_at TEXT/i);
  assert.match(migration, /CREATE INDEX idx_leads_archived_status ON leads\(archived_at, status\)/i);
  assert.doesNotMatch(migration, /DROP\s+(TABLE|COLUMN)|DELETE\s+FROM|UPDATE\s+leads/i);
});

test("lead API defaults to active records and supports archive filtering", () => {
  assert.match(route, /url\.searchParams\.get\("archived"\)/);
  assert.match(route, /archive==="active"\)clauses\.push\("l\.archived_at IS NULL"\)/);
  assert.match(route, /archive==="archived"\)clauses\.push\("l\.archived_at IS NOT NULL"\)/);
  assert.match(route, /Invalid archive filter/);
});

test("archive and restore retain lead history instead of deleting related records", () => {
  assert.match(route, /UPDATE leads SET archived_at=CURRENT_TIMESTAMP/);
  assert.match(route, /UPDATE leads SET archived_at=NULL/);
  assert.match(route, /Lead archived; related tasks and activity retained/);
  assert.match(route, /Lead restored from archive/);
  assert.doesNotMatch(route, /DELETE FROM tasks WHERE lead_id=.*DELETE FROM lead_activity WHERE lead_id=.*DELETE FROM leads WHERE id=/s);
});

test("CRM lead table offers active, archived, and all filters with restore action", () => {
  assert.match(html, /id="crmArchiveFilter"/);
  assert.match(html, /value="active">Active leads/);
  assert.match(html, /value="archived">Archived leads/);
  assert.match(html, /value="all">All leads/);
  assert.match(html, /data-crm-restore/);
  assert.match(html, /data-crm-archive/);
  assert.match(html, /\/restore/);
});
