#!/usr/bin/env node
"use strict";

// Exercise the real FCC provider alias matcher without loading browser-only code.
const fs = require("fs");
const vm = require("vm");
const source = fs.readFileSync("address-checker.js", "utf8");
const start = source.indexOf("function normalizeProviderName");
const end = source.indexOf("function showArea", start);
if (start < 0 || end < 0) throw new Error("Could not isolate provider matcher");

const context = { module: { exports: {} } };
vm.runInNewContext(
  source.slice(start, end) + "\nmodule.exports = { providerDirectoryMatch };",
  context,
  { filename: "address-checker-provider-matcher.js" }
);
const match = context.module.exports.providerDirectoryMatch;
const cases = [
  ["Charter Communications Inc.", "https://www.spectrum.com/internet"],
  ["Comcast Cable Communications LLC", "https://www.xfinity.com/learn/internet-service"],
  ["AT&T Mobility LLC", "https://www.att.com/internet/internet-air/"],
  ["AT&T", "https://www.att.com/internet/"],
  ["Verizon Fios", "https://www.verizon.com/home/internet/"],
  ["Mint Mobile", null],
  ["Unrelated Spectrum-like Services", null],
];

for (const [name, expected] of cases) {
  const actual = match(name);
  const url = actual ? actual.url : null;
  if (url !== expected) {
    throw new Error(name + ": expected " + expected + ", received " + url);
  }
}
console.log("FCC provider alias tests passed: legal-name aliases, AT&T Mobility destination and unknown-provider safety.");
