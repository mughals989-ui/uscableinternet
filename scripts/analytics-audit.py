#!/usr/bin/env python3
"""Static regression checks for USCableInternet GA4 and CRM event instrumentation."""
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
EXPECTED_MEASUREMENT_ID = "G-ZPV8JCZYVZ"
LEGACY_MEASUREMENT_ID = "G-5VCZGZE76Q"
EXPECTED_REGIONS = {
    "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR",
    "HU", "IS", "IE", "IT", "LV", "LI", "LT", "LU", "MT", "NL", "NO", "PL",
    "PT", "RO", "SK", "SI", "ES", "SE", "GB", "CH",
}


def fail(message: str) -> None:
    print(f"Analytics audit error: {message}", file=sys.stderr)
    raise SystemExit(1)


def read_required(path: str) -> str:
    file = ROOT / path
    if not file.is_file():
        fail(f"required file is missing: {path}")
    return file.read_text(encoding="utf-8", errors="replace")


consent = read_required("scripts/prepare-cookie-consent.py")
tracking = read_required("tracking.js")
checker = read_required("address-checker.js")
crm = read_required("crm-tracking.js")

bootstrap_match = re.search(r'BOOTSTRAP\s*=\s*r?"""([\s\S]*?)"""', consent)
if not bootstrap_match:
    fail("could not locate the generated analytics bootstrap")
bootstrap = bootstrap_match.group(1)

if EXPECTED_MEASUREMENT_ID not in bootstrap:
    fail(f"analytics bootstrap must use {EXPECTED_MEASUREMENT_ID}")
if LEGACY_MEASUREMENT_ID in bootstrap:
    fail("legacy GA4 measurement ID must not be restored")

regional_default = re.search(
    r'analytics_storage:\s*"denied"[\s\S]*?region:\s*\[([^\]]+)\]',
    bootstrap,
)
if not regional_default:
    fail("EEA/UK/Switzerland analytics_storage denied default is missing")
actual_regions = set(re.findall(r'"([A-Z]{2})"', regional_default.group(1)))
if not EXPECTED_REGIONS.issubset(actual_regions):
    fail(f"regional consent list is incomplete: {sorted(EXPECTED_REGIONS - actual_regions)}")
if not re.search(r'analytics_storage:\s*"granted"', bootstrap):
    fail("global analytics_storage granted default is missing")

required_tracking_events = {
    "address_check_start": 'send("address_check_start"',
    "provider_click": 'send("provider_click"',
    "phone_click": 'send("phone_click"',
}
for event, marker in required_tracking_events.items():
    if marker not in tracking:
        fail(f"tracking.js is missing {event}")

required_checker_events = {
    "address_check_submit": 'trackUciEvent("address_check_submit"',
    "address_check_results": 'trackUciEvent("address_check_results"',
}
for event, marker in required_checker_events.items():
    if marker not in checker:
        fail(f"address-checker.js is missing {event}")

# Confirm that lookup telemetry reports classifications/counts, not the typed address.
for event in ("address_check_submit", "address_check_results"):
    match = re.search(
        rf'trackUciEvent\("{event}",\s*\{{([^}}]*)\}}\)',
        checker,
    )
    if not match:
        fail(f"could not inspect {event} event parameters")
    params = match.group(1)
    if re.search(r'\b(?:value|address|query)\s*:', params):
        fail(f"{event} must not send raw address or query values")

if 'credentials: "omit"' not in crm:
    fail("CRM beacon must omit credentials")
if 'text/plain;charset=UTF-8' not in crm:
    fail("CRM beacon must use a simple text/plain CORS request")
if not re.search(
    r'JSON\.stringify\(\{\s*session_id:\s*crmSession,\s*event_type:\s*type,\s*page_path:',
    crm,
):
    fail("CRM payload must remain limited to session ID, event type and page path")

html_files = [
    path for path in ROOT.rglob("*.html")
    if not any(part in {".git", "_site", "node_modules"} for part in path.parts)
]
for path in html_files:
    html = path.read_text(encoding="utf-8", errors="replace")
    if html.count('id="uci-analytics-bootstrap"') != 1:
        fail(f"{path.relative_to(ROOT)} must contain exactly one analytics bootstrap")
    if EXPECTED_MEASUREMENT_ID not in html:
        fail(f"{path.relative_to(ROOT)} does not contain the expected GA4 ID")
    if LEGACY_MEASUREMENT_ID in html:
        fail(f"{path.relative_to(ROOT)} contains the legacy GA4 ID")

print(
    "Analytics audit passed: required GA4 events, consent defaults, CRM payload privacy "
    f"and {len(html_files)} HTML bootstraps verified."
)
