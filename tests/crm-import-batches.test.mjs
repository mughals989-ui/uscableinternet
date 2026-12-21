import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { crmRoute } from "../cloudflare/uscableinternet-stats-api/modules/crm-route.mjs";

test("email-list imports write in bounded batches and report actual inserted rows", async () => {
  const contacts = new Map();
  const list = { id: 7, name: "Batch test" };
  const batchSizes = [];
  const db = {
    prepare(sql) {
      let params = [];
      const statement = {
        sql,
        bind(...values) { params = values; return statement; },
        async first() {
          if (sql.startsWith("SELECT id FROM email_lists WHERE name=")) return list;
          if (sql.startsWith("SELECT COUNT(*) AS total FROM email_list_contacts")) return { total: contacts.size };
          return null;
        },
        async all() {
          if (sql.startsWith("SELECT email FROM email_list_contacts")) {
            const requested = new Set(params.slice(1).map(value => String(value).toLowerCase()));
            return { results: [...contacts.keys()].filter(email => requested.has(email)).map(email => ({ email })) };
          }
          return { results: [] };
        },
        async run() { return { meta: { changes: 0 } }; }
      };
      return statement;
    },
    async batch(statements) {
      batchSizes.push(statements.length);
      return statements.map(statement => {
        const [, email] = statement.params || [];
        const key = String(email || "").toLowerCase();
        if (contacts.has(key)) return { meta: { changes: 0 } };
        contacts.set(key, true);
        return { meta: { changes: 1 } };
      });
    }
  };
  const originalPrepare = db.prepare.bind(db);
  db.prepare = sql => {
    const statement = originalPrepare(sql);
    const bind = statement.bind;
    statement.bind = (...params) => {
      bind(...params);
      statement.params = params;
      return statement;
    };
    return statement;
  };

  const rows = Array.from({ length: 120 }, (_, index) => ({
    email: `contact${index}@example.com`,
    name: `Contact ${index}`,
    email_consent: true
  }));
  const request = new Request("https://example.test/admin/stats/api/email-lists/import", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Batch test", rows, commit: true })
  });
  const response = await crmRoute(request, { DB: db }, new URL(request.url));
  const payload = await response.json();

  assert.equal(response.status, 201);
  assert.equal(payload.imported, 120);
  assert.equal(payload.duplicates, 0);
  assert.deepEqual(batchSizes, [50, 50, 20]);
  assert.equal(contacts.size, 120);
  assert.ok(batchSizes.every(size => size <= 50));
});

test("email-list import UI previews and commits in retry-safe 100-row requests", async () => {
  const html = await readFile(new URL("../admin/stats/index.html", import.meta.url), "utf8");
  assert.match(html, /parsedRows\.length>1000/);
  assert.match(html, /i\+=100/);
  assert.match(html, /Any completed batches are safe to retry/);
  const route = await readFile(new URL("../cloudflare/uscableinternet-stats-api/modules/crm-route.mjs", import.meta.url), "utf8");
  assert.match(route, /existingCount:currentCount/);
  assert.match(route, /email IN \("\+placeholders\+"\)/);
});
