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
  for (const section of ["overview", "audience", "address", "providers", "seo", "technical", "revenue", "leads", "crm", "chat", "email", "ai", "live", "reports", "campaigns"]) {
    assert.match(html, new RegExp('data-tab-button="' + section + '"'));
  }
  assert.match(html, /navButtons\.forEach\(button=>\{button\.hidden=/);
  assert.match(html, /event\.key==="Enter"/);
  assert.match(html, /event\.key==="Escape"/);
});

test("tab activation restores valid URL hash and supports browser history", () => {
  assert.match(html, /function activateTab\(name\)/);
  assert.match(html, /panel\.hidden=panel\.dataset\.tabPanel!==name/);
  assert.match(html, /function tabFromLocation\(\)/);
  assert.match(html, /validTabNames\.has\(name\)\?name:"overview"/);
  assert.match(html, /window\.location\.hash=name/);
  assert.match(html, /window\.addEventListener\("hashchange",\(\)=>activateTab\(tabFromLocation\(\)\)\)/);
  assert.match(html, /activateTab\(tabFromLocation\(\)\)/);
  assert.match(html, /data-tab-panel="crm"/);
  assert.match(html, /data-tab-panel="email"/);
  assert.match(html, /data-tab-panel="chat"/);
});


test("CRM sidebar has one complete set of 15 navigation options", () => {
  const start = html.indexOf('<nav class="tabbar"');
  const end = html.indexOf("</nav>", start);
  assert.ok(start >= 0 && end > start);
  const nav = html.slice(start, end);
  const buttons = [...nav.matchAll(/data-tab-button="([^"]+)"/g)].map(match => match[1]);
  assert.equal(buttons.length, 15);
  assert.equal(new Set(buttons).size, 15);
  assert.doesNotMatch(nav, /<section class="grid"/);
  assert.match(html, /data-campaign-recover=/);
});


test("campaign UI stops automatic batch retries when recipient preparation fails", () => {
  assert.match(html, /while\(result\.status===\"processing\"&&Number\(result\.remaining\)>0&&Number\(result\.failed\|\|0\)===0\)/);
});
