import test from "node:test";
import assert from "node:assert/strict";
import { campaignQueueRoute } from "../cloudflare/uscableinternet-stats-api/modules/campaign-queue.mjs";

test("campaign queue processor remains disabled and cannot send mail", async () => {
  const response = await campaignQueueRoute(
    new Request("https://example.test/admin/stats/api/campaign-queue/12/process", { method: "POST", body: "{}" }),
    { DB: {} },
    new URL("https://example.test/admin/stats/api/campaign-queue/12/process")
  );
  assert.equal(response.status, 423);
  const payload = await response.json();
  assert.equal(payload.code, "CAMPAIGN_SENDING_DISABLED");
  assert.match(payload.error, /No emails were sent/);
});

test("campaign queue rejects non-POST state transitions", async () => {
  const response = await campaignQueueRoute(
    new Request("https://example.test/admin/stats/api/campaign-queue/12/queue"),
    { DB: {} },
    new URL("https://example.test/admin/stats/api/campaign-queue/12/queue")
  );
  assert.equal(response.status, 405);
});

test("campaign queue routes do not invoke Brevo or external fetch", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../cloudflare/uscableinternet-stats-api/modules/campaign-queue.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(source, /fetch\s*\(|BREVO_API_KEY|api\.brevo\.com/i);
  assert.match(source, /crm_campaign_jobs/);
  assert.match(source, /crm_campaign_recipients/);
});
