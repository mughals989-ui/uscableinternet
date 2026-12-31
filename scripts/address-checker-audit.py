#!/usr/bin/env python3
"""Static regression checks for address lookup races and FCC provider destinations."""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]


def fail(message: str) -> None:
    print(f"Address checker audit error: {message}", file=sys.stderr)
    raise SystemExit(1)


def read(path: str) -> str:
    file = ROOT / path
    if not file.is_file():
        fail(f"required file is missing: {path}")
    return file.read_text(encoding="utf-8", errors="replace")


source = read("address-checker.js")
renderer = read("availability-renderer.js")
check_page = read("check-address.html")

start = source.find('streetInput.addEventListener("input", function() {')
end = source.find('streetInput.addEventListener("keydown"', start)
if start < 0 or end < 0:
    fail("address autocomplete input handler could not be isolated")
input_handler = source[start:end]

for required in ("lookupSequence++;", 'var previousResults = $("res");', "previousResults.hidden = true;"):
    if required not in input_handler:
        fail(f"editing the address must invalidate stale results: missing {required}")

if "requestId !== lookupSequence" not in source:
    fail("older geocoding and coverage responses must be ignored")
if 'downValue == null || downValue === "" ? NaN : Number(downValue)' not in source:
    fail("null or empty FCC speed values must remain unknown, not zero")
if 'url:match ? match.url : ""' not in source:
    fail("unmatched FCC providers must remain unlinked unless an official destination is verified")
if 'normalized.indexOf(alias + " ") === 0' not in source:
    fail("provider names must use bounded alias matching, not arbitrary substring matching")
if 'aliases:["at and t mobility","att mobility","at t mobility","att mobility llc"]' not in source:
    fail("AT&T Mobility FCC names must resolve to the official Internet Air destination")
if '"https://www.att.com/internet/internet-air/"' not in source:
    fail("AT&T Internet Air must use its official product URL")
if "mint mobile" in source.lower():
    fail("unverified Mint Mobile home-internet fallback must not be offered")
if "Speed not reported" not in source or "area-level reported coverage" not in source:
    fail("unknown speed and area-level coverage disclosures must be preserved")
if '/address-checker.js?v=3' not in check_page:
    fail("check-address page must cache-bust the updated address checker")
if '/availability-renderer.js?v=4' not in source:
    fail("address checker must cache-bust the updated results renderer")
for required in ('href="https://betterwifi.net/us-cable-internet"', 'rel="sponsored nofollow noopener"', "We may earn a commission if you sign up"):
    if required not in renderer:
        fail(f"BetterWifi referral must stay labelled and marked as sponsored: missing {required}")
if "DIRECTV" not in renderer or "DISH" not in renderer:
    fail("DIRECTV and DISH TV options must remain in the address-results renderer")

print("Address checker audit passed: stale-result invalidation, FCC speeds, bounded provider aliases, official links and area-level disclosure.")
