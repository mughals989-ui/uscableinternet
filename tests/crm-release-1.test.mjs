import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import collector from "../cloudflare/uscableinternet-collector/collector.js";
import { notifyNewLeads } from "../cloudflare/uscableinternet-stats-api/modules/lead-alerts.mjs";

function d1() {
  const sql = new DatabaseSync(":memory:");
  sql.exec(`CREATE TABLE leads(id INTEGER PRIMARY KEY,name,email,phone,source,status,notes,email_consent,archived_at,created_at DEFAULT CURRENT_TIMESTAMP,updated_at);
    CREATE TABLE lead_activity(id INTEGER PRIMARY KEY,lead_id,activity_type,details,created_at DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE tasks(id INTEGER PRIMARY KEY,lead_id,title,due_at,status);
    CREATE TABLE email_unsubscribes(email,source);
    CREATE TABLE email_logs(id INTEGER PRIMARY KEY,recipient_email,recipient_name,subject,message_id,status);`);
  const prepare = (query) => {
    let values = [];
    const statement = {
      bind: (...v) => { values = v; return statement; },
      first: async () => sql.prepare(query).get(...values) ?? null,
      all: async () => ({ results: sql.prepare(query).all(...values) }),
      run: async () => { const r = sql.prepare(query).run(...values); return { meta: { last_row_id: Number(r.lastInsertRowid), changes: Number(r.changes) } }; }
    };
    return statement;
  };
  return { sql, prepare, batch: async (list) => Promise.all(list.map(s => s.run())) };
}

const form = { name: "Test Person", phone: "(555) 555-0123", email: "a@example.com", zip: "90210", service: "internet", source: "recommendation", callback_time: "morning", callback_timezone: "ET", consent: "yes" };
const submit = (env, extra = {}) => {
  const request = new Request("https://collect.uscableinternet.com/lead", { method: "POST", headers: { Origin: "https://uscableinternet.com", "Content-Type": "application/json" }, body: JSON.stringify({ ...form, ...extra }) });
  Object.defineProperty(request, "cf", { value: { country: "US" } });
  return collector.fetch(request, env);
};
const env = () => ({ DB: d1(), LEAD_NOTIFY: { send: async () => ({ messageId: "m" }) } });
const count = (e, table) => e.DB.sql.prepare("SELECT COUNT(*) AS n FROM " + table).get().n;

test("a repeat enquiry stays on one lead with one open callback task", async () => {
  const e = env();
  assert.equal((await submit(e)).status, 200);
  const second = await submit(e, { email: "b@example.com", phone: "555-555-0123" });
  assert.equal((await second.json()).customer_email, "skipped");
  assert.equal(count(e, "leads"), 1);
  assert.equal(count(e, "tasks"), 1);
});

test("marketing consent is saved only when the optional box is ticked", async () => {
  const e = env();
  await submit(e);
  assert.equal(e.DB.sql.prepare("SELECT email_consent AS c FROM leads").get().c, 0);
  await submit(e, { marketing_consent: "yes" });
  assert.equal(e.DB.sql.prepare("SELECT email_consent AS c FROM leads").get().c, 1);
});

test("a missing Turnstile token is rejected once the secret is set", async () => {
  const e = { ...env(), TURNSTILE_SECRET: "x" };
  assert.equal((await submit(e)).status, 400);
  assert.equal(count(e, "leads"), 0);
});

test("each enquiry is announced once", async () => {
  const e = env();
  await submit(e);
  const notify = async () => ({ sent: 1 });
  assert.equal((await notifyNewLeads(e, notify)).announced, 1);
  assert.equal((await notifyNewLeads(e, notify)).announced, 0);
});
