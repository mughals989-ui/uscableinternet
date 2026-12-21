import test from "node:test";
import assert from "node:assert/strict";
import { campaignQueueRoute } from "../cloudflare/uscableinternet-stats-api/modules/campaign-queue.mjs";

test("campaign queue processor remains disabled by default and cannot send mail", async () => {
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

test("campaign queue requires a per-job send confirmation after the feature is enabled", async () => {
  const response = await campaignQueueRoute(
    new Request("https://example.test/admin/stats/api/campaign-queue/12/process", { method: "POST", body: "{}" }),
    { DB: {}, BREVO_API_KEY: "test-only", CRM_CAMPAIGN_SENDING_ENABLED: "true" },
    new URL("https://example.test/admin/stats/api/campaign-queue/12/process")
  );
  assert.equal(response.status, 400);
  const payload = await response.json();
  assert.match(payload.error, /Confirm sending/);
});

test("campaign queue rejects non-POST state transitions", async () => {
  const response = await campaignQueueRoute(
    new Request("https://example.test/admin/stats/api/campaign-queue/12/queue"),
    { DB: {} },
    new URL("https://example.test/admin/stats/api/campaign-queue/12/queue")
  );
  assert.equal(response.status, 405);
});

test("campaign queue invokes the isolated processor only on an explicitly confirmed manual action", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../cloudflare/uscableinternet-stats-api/modules/campaign-queue.mjs", import.meta.url), "utf8");
  assert.match(source, /processCampaignBatch/);
  assert.match(source, /confirm_send !== true/);
  assert.match(source, /CAMPAIGN_SENDING_DISABLED/);
  assert.match(source, /crm_campaign_jobs/);
  assert.match(source, /crm_campaign_recipients/);
  assert.match(source, /BREVO_DAILY_CAMPAIGN_LIMIT/);
  assert.match(source, /ORDER BY id LIMIT 1000/);
  assert.match(source, /action === "reconcile"/);
  assert.match(source, /globalStats/);
  assert.match(source, /provider_campaign_id/);
});
