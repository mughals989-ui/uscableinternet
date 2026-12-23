import test from "node:test";
import assert from "node:assert/strict";
import { geminiAssistantRoute } from "../cloudflare/uscableinternet-stats-api/modules/ai-assistant.mjs";

function mockDb() {
  return {
    prepare(sql) {
      return {
        async first() { return {}; },
        async all() { return { results: [] }; }
      };
    }
  };
}

test("Gemini assistant rejects oversized bodies even without Content-Length", async () => {
  const request = new Request("https://example.test/admin/stats/api/ai/assistant", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: "x".repeat(12001) })
  });
  assert.equal(request.headers.has("content-length"), false);
  const response = await geminiAssistantRoute(request, { GEMINI_API_KEY: "test-key" });
  assert.equal(response.status, 413);
});

test("Gemini assistant strips control characters and uses the supported Flash model", async () => {
  const originalFetch = globalThis.fetch;
  let sent;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent");
    sent = JSON.parse(options.body);
    return Response.json({ candidates: [{ content: { parts: [{ text: "CRM summary received." }] } }] });
  };
  try {
    const request = new Request("https://example.test/admin/stats/api/ai/assistant", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "hello\u0001world" })
    });
    const response = await geminiAssistantRoute(request, {
      GEMINI_API_KEY: "test-key",
      DB: mockDb()
    });
    assert.equal(response.status, 200);
    assert.match(sent.contents.at(-1).parts[0].text, /Administrator question: hello world$/);
    assert.equal((await response.json()).answer, "CRM summary received.");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
