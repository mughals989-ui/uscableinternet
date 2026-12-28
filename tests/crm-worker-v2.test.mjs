import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { crmV2Route } from "../cloudflare/uscableinternet-stats-api/modules/v2-route.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("v2 health route returns a versioned readiness envelope", async () => {
  const response = await crmV2Route(
    new Request("https://example.test/admin/stats/api/v2/health"),
    {},
    new URL("https://example.test/admin/stats/api/v2/health")
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    ok: true,
    data: { api: "crm", version: 2, status: "ready" }
  });
});

test("v2 counters use one bounded aggregate D1 query and normalize values", async () => {
  let prepareCalls = 0;
  let firstCalls = 0;
  let sql = "";
  const env = {
    DB: {
      prepare(query) {
        prepareCalls++;
        sql = query;
        return {
          async first() {
            firstCalls++;
            return { unread_chats: 2, unread_emails: 3, due_tasks: 4, new_leads: 5 };
          }
        };
      }
    }
  };
  const response = await crmV2Route(
    new Request("https://example.test/admin/stats/api/v2/counters"),
    env,
    new URL("https://example.test/admin/stats/api/v2/counters")
  );
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(prepareCalls, 1);
  assert.equal(firstCalls, 1);
  assert.match(sql, /chat_conversations/);
  assert.match(sql, /email_messages/);
  assert.match(sql, /tasks/);
  assert.match(sql, /leads/);
  assert.deepEqual(payload.data, {
    unread_chats: 2, unread_emails: 3, due_tasks: 4, new_leads: 5
  });
  assert.ok(payload.meta.generated_at);
});

test("v2 foundation rejects unsupported methods and unknown routes", async () => {
  const methodResponse = await crmV2Route(
    new Request("https://example.test/admin/stats/api/v2/counters", { method: "POST" }),
    {},
    new URL("https://example.test/admin/stats/api/v2/counters")
  );
  assert.equal(methodResponse.status, 405);
  assert.equal((await methodResponse.json()).error.code, "METHOD_NOT_ALLOWED");

  const missingResponse = await crmV2Route(
    new Request("https://example.test/admin/stats/api/v2/unknown"),
    {},
    new URL("https://example.test/admin/stats/api/v2/unknown")
  );
  assert.equal(missingResponse.status, 404);
  assert.equal((await missingResponse.json()).error.code, "NOT_FOUND");
});

test("all extracted Worker modules resolve and expose their expected handlers", async () => {
  const [shared, chat, mail, push, brevo, crm] = await Promise.all([
    import("../cloudflare/uscableinternet-stats-api/modules/shared.mjs"),
    import("../cloudflare/uscableinternet-stats-api/modules/chat.mjs"),
    import("../cloudflare/uscableinternet-stats-api/modules/mail.mjs"),
    import("../cloudflare/uscableinternet-stats-api/modules/push.mjs"),
    import("../cloudflare/uscableinternet-stats-api/modules/brevo.mjs"),
    import("../cloudflare/uscableinternet-stats-api/modules/crm-route.mjs")
  ]);
  assert.equal(typeof shared.authorized, "function");
  assert.equal(typeof chat.publicChatRoute, "function");
  assert.equal(typeof mail.parseMailPart, "function");
  assert.equal(typeof push.pushNotify, "function");
  assert.equal(typeof brevo.brevoApiRequest, "function");
  assert.equal(typeof crm.crmRoute, "function");
});

test("CRM KPIs use API summary totals instead of the filtered lead slice", async () => {
  const html = await read("../admin/stats/index.html");
  assert.match(html, /summary\.total\?\?leads\.length/);
  assert.match(html, /summary\.overdue_tasks\?\?0/);
});

test("email command drafts use real line breaks and replies avoid duplicate Re prefixes", async () => {
  const html = await read("../admin/stats/index.html");
  const start = html.indexOf("// Free, deterministic command parser");
  const end = html.indexOf('$("emailComposeForm").addEventListener("submit"', start);
  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(html.slice(start, end), /\\\\n/);

  const route = await read("../cloudflare/uscableinternet-stats-api/modules/crm-route.mjs");
  assert.match(route, /subject:\/\^re:\/i\.test\(parent\.subject\)\?parent\.subject:"Re: "\+parent\.subject/);
});

test("address funnel and consent-gated event allowlist include the missing events", async () => {
  const [address, tracking, collector] = await Promise.all([
    read("../address-checker.js"),
    read("../crm-tracking.js"),
    read("../cloudflare/uscableinternet-collector/collector.js")
  ]);
  assert.match(address, /trackUciEvent\("address_check_start"/);
  assert.match(tracking, /"address_check_start"/);
  assert.match(tracking, /"rural_lead_submit"/);
  assert.match(tracking, /"affiliate_click"/);
  assert.match(collector, /"address_check_start"/);
});

test("email inbox exposes safe threaded history and searchable read-state filters", async () => {
  const [route, html] = await Promise.all([
    read("../cloudflare/uscableinternet-stats-api/modules/crm-route.mjs"),
    read("../admin/stats/index.html")
  ]);
  assert.match(route, /read\|reply\|delete\|thread/);
  assert.match(route, /action==="thread"&&method==="GET"/);
  assert.match(route, /WHERE thread_id=\? OR id=\?/);
  assert.match(route, /\.bind\(threadId,id\)\.all\(\)/);
  assert.match(html, /id="emailInboxSearch"/);
  assert.match(html, /id="emailInboxFilter"/);
  assert.match(html, /function renderEmailInbox\(\)/);
  assert.match(html, /\/admin\/stats\/api\/emails\/"\+id\+"\/thread/);
  assert.match(html, /email-thread-message/);
});

test("CRM email center has folder views and durable Brevo unsubscribe suppression", async () => {
  const [html, route, mail, migration] = await Promise.all([
    read("../admin/stats/index.html"),
    read("../cloudflare/uscableinternet-stats-api/modules/crm-route.mjs"),
    read("../cloudflare/uscableinternet-stats-api/modules/mail.mjs"),
    read("../cloudflare/uscableinternet-stats-api/migrations/0006_email_center_folders_unsubscribe.sql")
  ]);
  for (const folder of ["inbox", "sent", "archived", "spam", "trash", "all"]) {
    assert.match(html, new RegExp('data-email-folder="' + folder + '"'));
  }
  assert.match(html, /Unsubscribe sender/);
  assert.match(html, /\/admin\/stats\/api\/email-unsubscribe/);
  assert.match(route, /email_unsubscribes/);
  assert.match(route, /emailBlacklisted:true/);
  assert.match(route, /status='suppressed'.*status='pending'/s);
  assert.match(route, /DELETE FROM email_list_contacts WHERE lower\(trim\(email\)\)=\?/);
  assert.match(mail, /mailbox_folder\) VALUES\('outbound'/);
  assert.match(migration, /ALTER TABLE email_messages ADD COLUMN mailbox_folder/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS email_unsubscribes/);
});
