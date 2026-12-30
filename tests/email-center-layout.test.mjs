import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../admin/stats/index.html", import.meta.url), "utf8");

test("Email Center uses a compact Brevo connection header and keeps its tabs", () => {
  assert.match(html, /<h2>Email Center<\/h2>/);
  assert.match(html, /id="brevoConnectionStatus"/);
  for (const tab of ["overview", "inbox", "compose", "audiences", "campaigns", "reports", "brevo"]) {
    assert.match(html, new RegExp('data-email-tab="' + tab + '"'));
  }
  assert.match(html, /email-center-active/);
  assert.match(html, /controls label\[for="range"\]/);
});

test("Brevo rates and bounce counts are sourced only from returned campaign statistics", () => {
  for (const field of ["sent", "delivered", "uniqueViews", "hardBounces", "softBounces"]) {
    assert.match(html, new RegExp('"'+field+'"'));
  }
  assert.match(html, /totals\[key\+"Available"\]/);
  assert.match(html, /Metrics are not estimated/);
  assert.match(html, /Delivery rate/);
  assert.match(html, /Hard bounces/);
  assert.match(html, /Soft bounces/);
});

test("Email Center preserves consent and unsubscribe protections", () => {
  assert.match(html, /Only contacts marked with explicit email marketing consent/);
  assert.match(html, /required unsubscribe link is included automatically/);
  assert.match(html, /Brevo's suppression list/);
  assert.match(html, /I confirm this list contains only people who explicitly agreed/);
});
