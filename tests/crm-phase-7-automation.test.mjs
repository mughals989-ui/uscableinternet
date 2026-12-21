import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseMailPart, mailHtmlToText } from "../cloudflare/uscableinternet-stats-api/modules/mail.mjs";
const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Web Push base64url encoder replaces plus and slash characters, not backslashes", async () => {
  const source = await read("../cloudflare/uscableinternet-stats-api/modules/push.mjs");
  assert.ok(source.includes(String.raw`replace(/\+/g,"-")`));
  assert.ok(source.includes(String.raw`replace(/\//g,"_")`));
  assert.doesNotMatch(source, /replace\(\/\\\\\+\/g/);
});

test("push delivery is bounded to ten concurrent endpoints and batches expired cleanup", async () => {
  const source = await read("../cloudflare/uscableinternet-stats-api/modules/push.mjs");
  assert.match(source, /offset\+=10/);
  assert.match(source, /Promise\.all\(chunk\.map/);
  assert.match(source, /env\.DB\.batch\(statements\)/);
  assert.match(source, /offset\+=50/);
});

test("email and visitor chat notifications run through the Worker execution context", async () => {
  const [worker, chat] = await Promise.all([
    read("../cloudflare/uscableinternet-stats-api/worker.js"),
    read("../cloudflare/uscableinternet-stats-api/modules/chat.mjs")
  ]);
  assert.match(worker, /async email\(message, env, ctx\)/);
  assert.match(worker, /ctx\.waitUntil\(pushNotify/);
  assert.match(worker, /async fetch\(request, env, ctx\)/);
  assert.match(worker, /publicChatRoute\(request, env, url, ctx\)/);
  assert.match(chat, /function schedulePush\(ctx, env, payload\)/);
  assert.match(chat, /ctx\.waitUntil\(pushNotify/);
});

test("notification dashboard uses one v2 counters request every 60 seconds only while visible", async () => {
  const source = await read("../admin-notifications.js");
  assert.match(source, /\/admin\/stats\/api\/v2\/counters/);
  assert.match(source, /POLL_MS = 60000/);
  assert.match(source, /document\.visibilityState !== "visible"/);
  assert.match(source, /document\.addEventListener\("visibilitychange", startPolling\)/);
  assert.doesNotMatch(source, /api\/emails|api\/chat\/conversations|15000/);
});



test("email parser reads standard headers and multipart plain-text bodies", () => {
  const raw = [
    "From: customer@example.com",
    "Subject: Internet availability question",
    "Content-Type: multipart/alternative; boundary=\"mail-boundary\"",
    "",
    "--mail-boundary",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 7bit",
    "",
    "Hello, is fiber available at my address?",
    "--mail-boundary",
    "Content-Type: text/html; charset=UTF-8",
    "",
    "<p>Hello</p>",
    "--mail-boundary--"
  ].join("\r\n");
  const parsed = parseMailPart(raw);
  assert.match(parsed.text, /fiber available/);
  assert.equal(parsed.attachments, 0);
});

test("HTML-only inbound email is safely converted to readable text with links", () => {
  const html = '<p>Please review <a href="https://example.com/plans">our plans</a>.</p>';
  assert.equal(mailHtmlToText(html), "Please review our plans (https://example.com/plans).");
});

test("Worker imports the HTML-to-text helper and parses whitespace after email header colons", async () => {
  const worker = await read("../cloudflare/uscableinternet-stats-api/worker.js");
  const mail = await read("../cloudflare/uscableinternet-stats-api/modules/mail.mjs");
  assert.match(worker, /import \{ parseMailPart, decodeMailHeader, mailHtmlToText \}/);
  assert.ok(worker.includes('k+":\\\\s*('));
  assert.ok(mail.includes('k+":\\\\s*('));
  assert.match(mail, /export function mailHtmlToText/);
});
