import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("campaign queue migration is additive, idempotent, and models uncertain sends", async () => {
  const sql = await readFile(new URL("../cloudflare/uscableinternet-stats-api/migrations/0001_crm_campaign_queue.sql", import.meta.url), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS crm_campaign_jobs/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS crm_campaign_recipients/);
  assert.match(sql, /UNIQUE\(campaign_job_id, email\)/);
  assert.match(sql, /'uncertain'/);
  assert.match(sql, /lease_token/);
  assert.match(sql, /lease_expires_at/);
  assert.match(sql, /send_started_at/);
  assert.match(sql, /REFERENCES email_lists\(id\)/);
  assert.doesNotMatch(sql, /DROP TABLE|DROP COLUMN|ALTER TABLE|DELETE FROM/i);
});

test("campaign queue schema distinguishes job and recipient terminal states", async () => {
  const sql = await readFile(new URL("../cloudflare/uscableinternet-stats-api/migrations/0001_crm_campaign_queue.sql", import.meta.url), "utf8");
  for (const state of ["draft","queued","processing","completed","failed","uncertain","cancelled"]) assert.ok(sql.includes("'" + state + "'"));
  for (const state of ["pending","sending","sent","failed","uncertain","suppressed"]) assert.ok(sql.includes("'" + state + "'"));
});

test("campaign queue Brevo migration adds provider tracking without destructive changes", async () => {
  const sql = await readFile(new URL("../cloudflare/uscableinternet-stats-api/migrations/0002_crm_campaign_brevo_processor.sql", import.meta.url), "utf8");
  for (const column of ["provider_list_id", "provider_campaign_id", "send_attempted_at", "provider_synced_at"]) assert.ok(sql.includes(column));
  assert.match(sql, /ADD COLUMN/);
  assert.match(sql, /CREATE INDEX IF NOT EXISTS/);
  assert.doesNotMatch(sql, /DROP TABLE|DROP COLUMN|DELETE FROM|UPDATE\s+crm_campaign_/i);
});
