import test from "node:test";
import assert from "node:assert/strict";
import {
  campaignBatchOptions,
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

test("processor module contains no email provider or network send integration", async () => {
  const source = await (await import("node:fs/promises")).readFile(
    new URL("../cloudflare/uscableinternet-stats-api/modules/campaign-processor.mjs", import.meta.url), "utf8"
  );
  assert.doesNotMatch(source, /fetch\s*\(|BREVO_API_KEY|api\.brevo\.com|sendCrmEmail/i);
  assert.match(source, /status='uncertain'/);
  assert.match(source, /status='queued'/);
  assert.match(source, /LIMIT \?/);
});
