import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../admin/stats/index.html", import.meta.url), "utf8");

test("CRM workspace navigation is grouped and searchable", () => {
  assert.match(html, /id="crmNavSearch"[^>]*type="search"/);
  assert.match(html, /aria-label="Search dashboard sections"/);
  for (const group of ["analytics", "customers", "marketing"]) {
    assert.match(html, new RegExp('data-nav-heading="' + group + '"'));
  }
  for (const section of ["overview", "audience", "address", "providers", "seo", "technical", "revenue", "leads", "crm", "chat", "email", "live", "reports", "campaigns"]) {
    assert.match(html, new RegExp('data-tab-button="' + section + '"'));
  }
  assert.match(html, /navButtons\.forEach\(button=>\{button\.hidden=/);
  assert.match(html, /event\.key==="Enter"/);
  assert.match(html, /event\.key==="Escape"/);
});

test("existing tab activation and content panel behavior remain wired", () => {
  assert.match(html, /function activateTab\(name\)/);
  assert.match(html, /panel\.hidden=panel\.dataset\.tabPanel!==name/);
  assert.match(html, /activateTab\("overview"\)/);
  assert.match(html, /data-tab-panel="crm"/);
  assert.match(html, /data-tab-panel="email"/);
  assert.match(html, /data-tab-panel="chat"/);
});
