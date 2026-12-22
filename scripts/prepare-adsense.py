#!/usr/bin/env python3
"""Add the site's AdSense verification tag to content pages before deployment."""
from pathlib import Path
import re
import sys

TAG = '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9881297789589296" crossorigin="anonymous"></script>'
EXCLUDED_ROOT_FILES = {"404.html", "check-address.html", "speed-test.html", "contact.html", "privacy.html", "terms.html", "affiliate-disclosure.html", "recommendation-request.html", "live-chat.html"}
EXCLUDED_ROUTE_DIRS = {"check-address", "speed-test", "admin", "recommendation-request", "contact", "privacy", "terms", "affiliate-disclosure", "live-chat", "chat"}
ROOT = Path(__file__).resolve().parents[1]

# Normalize legacy sitewide disclosure copy before AdSense validation/deployment.
# Older editorial and state pages may still contain this exact outdated denial.
LEGACY_DISCLOSURE = "We link directly to official provider websites and do not currently participate in affiliate programs."
CURRENT_DISCLOSURE = ("Some links go directly to providers. USCableInternet.com participates in the "
                     "Frontpoint Consumer Affiliate Program and may receive compensation for qualifying "
                     "purchases. Certain DIRECTV calls may also be handled by an authorized dealer, "
                     "with compensation for qualifying sales. See our Affiliate Disclosure.")
for html_path in ROOT.rglob("*.html"):
    relative = html_path.relative_to(ROOT)
    if any(part.startswith(".") or part == "_site" for part in relative.parts):
        continue
    page = html_path.read_text(encoding="utf-8")
    if LEGACY_DISCLOSURE in page:
        html_path.write_text(page.replace(LEGACY_DISCLOSURE, CURRENT_DISCLOSURE), encoding="utf-8")

updated = 0
already = 0
errors = []
for path in ROOT.rglob("*.html"):
    relative = path.relative_to(ROOT)
    if any(part.startswith(".") or part == "_site" for part in relative.parts):
        continue
    if relative.as_posix() in EXCLUDED_ROOT_FILES or any(part in EXCLUDED_ROUTE_DIRS for part in relative.parts[:-1]):
        continue
    content = path.read_text(encoding="utf-8")
    if "ca-pub-9881297789589296" in content:
        already += 1
        continue
    match = re.search(r"</head\s*>", content, flags=re.IGNORECASE)
    if not match:
        errors.append(str(relative))
        continue
    content = content[:match.start()] + TAG + "\n" + content[match.start():]
    path.write_text(content, encoding="utf-8")
    updated += 1

if errors:
    print("AdSense injection failed: pages missing </head>:", ", ".join(errors))
    sys.exit(1)
if updated == 0 and already == 0:
    print("AdSense injection failed: no eligible HTML pages found.")
    sys.exit(1)
# Fail the build if privacy/affiliate disclosures regress or the authorized seller file is missing.
privacy_path = ROOT / "privacy.html"
privacy_text = privacy_path.read_text(encoding="utf-8") if privacy_path.is_file() else ""
required_privacy_sections = (
    "Advertising and Google AdSense",
    "Google Ads Settings",
    "YourAdChoices",
    "Provider links and site interactions",
    "Frontpoint Consumer Affiliate Program",
)
missing_sections = [section for section in required_privacy_sections if section not in privacy_text]
if missing_sections:
    print("AdSense privacy disclosure is incomplete:", ", ".join(missing_sections))
    sys.exit(1)
ads_txt_path = ROOT / "ads.txt"
required_ads_txt_entry = "google.com, pub-9881297789589296, DIRECT, f08c47fec0942fa0"
if not ads_txt_path.is_file() or required_ads_txt_entry not in ads_txt_path.read_text(encoding="utf-8"):
    errors.append("ads.txt is missing the authorized Google AdSense seller entry")

for path in ROOT.rglob("*.html"):
    relative = path.relative_to(ROOT)
    if any(part.startswith(".") or part == "_site" for part in relative.parts):
        continue
    excluded = relative.as_posix() in EXCLUDED_ROOT_FILES or any(part in EXCLUDED_ROUTE_DIRS for part in relative.parts[:-1])
    has_tag = "ca-pub-9881297789589296" in path.read_text(encoding="utf-8")
    if excluded and has_tag:
        errors.append(f"{relative}: excluded page unexpectedly contains AdSense code")
    elif not excluded and not has_tag:
        errors.append(f"{relative}: public content page is missing AdSense code")

# Keep the active Frontpoint partnership disclosure consistent and prevent the old denial from returning.
for path in ROOT.rglob("*.html"):
    relative = path.relative_to(ROOT)
    if any(part.startswith(".") or part == "_site" for part in relative.parts):
        continue
    if any(part in EXCLUDED_ROUTE_DIRS for part in relative.parts[:-1]):
        continue
    page_text = path.read_text(encoding="utf-8")
    if "do not currently participate in affiliate programs" in page_text.lower():
        errors.append(f"{relative}: outdated statement contradicts the active Frontpoint affiliate disclosure")
for required_path in ("about.html", "affiliate-disclosure.html", "privacy.html"):
    path = ROOT / required_path
    if not path.is_file() or "Frontpoint Consumer Affiliate Program" not in path.read_text(encoding="utf-8"):
        errors.append(f"{required_path}: active Frontpoint affiliate disclosure is missing")

if errors:
    print("AdSense coverage validation failed:")
    print("\n".join(errors))
    sys.exit(1)

print(f"AdSense verification tag present on {updated} updated editorial pages; {already} already contained it. Form, contact, legal, private and tool pages excluded; privacy and ads.txt checks passed.")
