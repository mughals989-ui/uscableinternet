import test from "node:test";
import assert from "node:assert/strict";
import {
  campaignBatchOptions,
  campaignSendingEnabled,
  processCampaignBatch,
  CAMPAIGN_PROCESSOR_LIMITS
} from "../cloudflare/uscableinternet-stats-api/modules/campaign-processor.mjs";

test("campaign processor applies conservative bounded defaults", () => {
  assert.deepEqual(campaignBatchOptions({ jobId: 7, leaseToken: "lease:abc-123" }), {
    jobId: 7, batchSize: 25, leaseSeconds: 120, leaseToken: "lease:abc-123"
  });
  assert.equal(CAMPAIGN_PROCESSOR_LIMITS.maxBatchSize, 100);
  assert.equal(CAMPAIGN_PROCESSOR_LIMITS.maxLeaseSeconds, 600);
});

test("campaign processor rejects invalid identifiers, batch sizes, leases, and tokens", () => {
  for (const options of [
    { jobId: 0, leaseToken: "abc" },
    { jobId: 1, batchSize: 101, leaseToken: "abc" },
    { jobId: 1, batchSize: 0, leaseToken: "abc" },
    { jobId: 1, leaseSeconds: 29, leaseToken: "abc" },
    { jobId: 1, leaseSeconds: 601, leaseToken: "abc" },
    { jobId: 1, leaseToken: "" },
    { jobId: 1, leaseToken: "bad token" }
  ]) assert.throws(() => campaignBatchOptions(options), TypeError);
});

test("Brevo sending requires both an explicit feature flag and a configured secret", () => {
  assert.equal(campaignSendingEnabled({}), false);
  assert.equal(campaignSendingEnabled({ BREVO_API_KEY: "configured" }), false);
  assert.equal(campaignSendingEnabled({ CRM_CAMPAIGN_SENDING_ENABLED: "true" }), false);
  assert.equal(campaignSendingEnabled({ CRM_CAMPAIGN_SENDING_ENABLED: "false", BREVO_API_KEY: "configured" }), false);
  assert.equal(campaignSendingEnabled({ CRM_CAMPAIGN_SENDING_ENABLED: "true", BREVO_API_KEY: "configured" }), true);
});

test("disabled processor does not touch D1 or call Brevo", async () => {
  let touched = false;
  const db = { prepare() { touched = true; throw new Error("D1 must not be touched"); } };
  const result = await processCampaignBatch(db, {}, { jobId: 1, leaseToken: "lease:test" });
  assert.equal(result.code, "CAMPAIGN_SENDING_DISABLED");
  assert.equal(touched, false);
});

test("processor keeps provider sends manual and treats ambiguous send results as uncertain", async () => {
  const source = await (await import("node:fs/promises")).readFile(
    new URL("../cloudflare/uscableinternet-stats-api/modules/campaign-processor.mjs", import.meta.url), "utf8"
  );
  assert.match(source, /CRM_CAMPAIGN_SENDING_ENABLED === "true"/);
  assert.match(source, /send_attempted_at IS NULL/);
  assert.match(source, /emailCampaigns\/" \+ campaignId \+ "\/sendNow/);
  assert.match(source, /status='uncertain'/);
  assert.match(source, /provider_synced_at/);
  assert.match(source, /LOWER\(consent_source\) LIKE '%explicit consent%'/);
  assert.match(source, /LOWER\(consent_source\) LIKE '%user-confirmed permission%'/);
  assert.match(source, /unlinkListIds/);
  assert.match(source, /emailCampaigns\/" \+ campaignId \+ "\?statistics=globalStats/);
  assert.match(source, /brevoStatus !== "sent"/);
  assert.match(source, /LIMIT \?/);
  assert.match(source, /listIds: \[brevoListId\]/);
  assert.ok(source.includes("const data = { attributes, listIds: [brevoListId] }"));
  assert.match(source, /status: failed > 0 \? "paused" : "processing"/);
  assert.match(source, /Preparation paused after/);
  assert.doesNotMatch(source, /tag:\s*"crm-queue-job-/);
});


test("expired lease recovery distinguishes preparation from a possible Brevo send", async () => {
  const source = await (await import("node:fs/promises")).readFile(
    new URL("../cloudflare/uscableinternet-stats-api/modules/campaign-processor.mjs", import.meta.url), "utf8"
  );
  assert.match(source, /sendMayHaveStarted = !!job.send_attempted_at \|\| Number\(job.provider_campaign_id\) > 0/);
  assert.match(source, /provider_synced_at IS NULL THEN 'pending' ELSE 'sending'/);
  assert.match(source, /status='uncertain'/);
  assert.match(source, /send_attempted_at IS NULL AND provider_campaign_id IS NULL/);
});


test("campaign queue uses small resumable batches", async () => {
  const source = await (await import("node:fs/promises")).readFile(
    new URL("../cloudflare/uscableinternet-stats-api/modules/campaign-queue.mjs", import.meta.url), "utf8"
  );
  assert.match(source, /batchSize: 5, leaseSeconds: 240/);
});


test("campaign reconciliation trusts a complete Brevo sent count even when provider status is in_review", async () => {
  const source = await (await import("node:fs/promises")).readFile(
    new URL("../cloudflare/uscableinternet-stats-api/modules/campaign-queue.mjs", import.meta.url), "utf8"
  );
  assert.match(source, /if \(reportedSent >= expected && expected > 0\)/);
  assert.doesNotMatch(source, /brevoStatus === "sent" && reportedSent >= expected/);
  assert.match(source, /failed_count=0/);
  assert.match(source, /provider status:/);
  assert.match(source, /No retry was started/);
});
