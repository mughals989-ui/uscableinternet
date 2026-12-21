import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("marketing performance dashboard summarizes Brevo campaign totals", async () => {
  const html = await read("../admin/stats/index.html");
  assert.match(html, /id="emailCampaignMetrics"/);
  assert.match(html, /sum\.sent\+=Number\(stats\.sent\|\|0\)/);
  assert.match(html, /sum\.delivered\+=Number\(stats\.delivered\|\|0\)/);
  assert.match(html, /sum\.opens\+=Number\(stats\.uniqueViews\|\|0\)/);
  assert.match(html, /sum\.clicks\+=Number\(stats\.uniqueClicks\|\|0\)/);
  assert.match(html, /totals\.opens\/totals\.delivered/);
});

test("campaign search and status filters only filter the loaded report rows", async () => {
  const html = await read("../admin/stats/index.html");
  assert.match(html, /id="emailCampaignSearch"/);
  assert.match(html, /id="emailCampaignStatus"/);
  assert.match(html, /emailCampaignRows\.filter/);
  assert.match(html, /addEventListener\("input",renderEmailCampaigns\)/);
  assert.match(html, /addEventListener\("change",renderEmailCampaigns\)/);
  assert.match(html, /crmRequest\("\/admin\/stats\/api\/email-campaigns"\)/);
});
