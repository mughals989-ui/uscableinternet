#!/usr/bin/env python3
"""Fail the build if public pages contain outdated or duplicated affiliate disclosures."""
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
STALE_PHRASES = (
    "do not currently participate in affiliate programs",
    "do not participate in affiliate programs",
    "we have no affiliate programs",
)
NOTICE_PATTERN = re.compile(
    r"""<p\b(?=[^>]*\bclass\s*=\s*["'][^"']*\bnotice\b[^"']*["'])[^>]*>[\s\S]*?</p>""",
    re.I,
)
BANNER_PATTERN = re.compile(
    r"""<div\b(?=[^>]*\bclass\s*=\s*["'][^"']*\bdisc\b)""",
    re.I,
)
APPROVED_CALL_DISCLOSURE = "USCableInternet is an independent comparison and referral website, not a provider, authorized dealer or provider representative. Another company may answer some calls, and we may be compensated for qualifying calls or referrals."
LEGACY_DIRECTV_PATTERNS = (
    re.compile(r"handled by an authorized (?:DIRECTV )?dealer", re.I),
    re.compile(r"Calls to our listed phone number, including certain DIRECTV inquiries", re.I),
    re.compile(r"Calls to 888-630-3881, including certain DIRECTV inquiries", re.I),
    re.compile(r"Certain calls to 888-630-3881, including DIRECTV inquiries", re.I),
    re.compile(r"Certain calls to 888-630-3881, including DIRECTV inquiries", re.I),
    re.compile(r"We do not claim compensation from DIRECTV inquiries or phone sales", re.I),
    re.compile(r"does not claim compensation from DIRECTV calls or phone sales", re.I),
    re.compile(r"Certain qualifying DIRECTV inquiries may", re.I),
    re.compile(r"Certain DIRECTV inquiries may", re.I),
    re.compile(r"USCableInternet\.com is an independent comparison website(?: and)?(?:, not| is not) an authorized dealer, agent, or representative", re.I),
    re.compile(r"Certain DIRECTV calls may", re.I),
    re.compile(r"qualifying DIRECTV phone referrals", re.I),
    re.compile(r"USCableInternet\.com is not an authorized dealer, agent, or representative", re.I),
    re.compile(r"USCableInternet\.com does not claim authorized dealer", re.I),
    re.compile(r"We are an independent comparison website and are not an authorized dealer", re.I),
)
PHONE_LINK_PATTERN = re.compile(
    r'<a\b(?![^>]*\bnav-call\b)(?=[^>]*\bhref\s*=\s*["\']tel:8886303881["\'])[^>]*>[\s\S]*?</a>',
    re.I,
)
PHONE_DISCLOSURE_PATTERN = re.compile(
    r'<small class="phone-disclosure"[^>]*>' + re.escape(APPROVED_CALL_DISCLOSURE) + r'</small>',
    re.I,
)
DUPLICATE_NOTICE_PATTERN = re.compile(
    r"(?:Frontpoint Consumer Affiliate Program|affiliate disclosure|Calls to 888-630-3881|Certain DIRECTV calls)",
    re.I,
)

def main() -> int:
    pages = sorted(path for path in ROOT.rglob("*.html") if ".git" not in path.parts and "_site" not in path.parts)
    issues = []
    for path in pages:
        if "admin" in path.relative_to(ROOT).parts:
            continue
        content = path.read_text(encoding="utf-8", errors="replace")
        lowered = content.lower()
        for phrase in STALE_PHRASES:
            if phrase in lowered:
                issues.append(f"{path.relative_to(ROOT)}: outdated affiliate statement: {phrase}")
        for pattern in LEGACY_DIRECTV_PATTERNS:
            if pattern.search(content):
                issues.append(f"{path.relative_to(ROOT)}: outdated DIRECTV call/dealer disclosure wording")
                break
        for phone_link in PHONE_LINK_PATTERN.finditer(content):
            following = content[phone_link.end():]
            if not re.match(r"\s*" + PHONE_DISCLOSURE_PATTERN.pattern, following, re.I):
                issues.append(f"{path.relative_to(ROOT)}: phone link is missing its adjacent DIRECTV call disclosure")
        if BANNER_PATTERN.search(content):
            for notice in NOTICE_PATTERN.findall(content):
                if DUPLICATE_NOTICE_PATTERN.search(notice):
                    issues.append(f"{path.relative_to(ROOT)}: duplicate affiliate disclosure in notice paragraph")
    if issues:
        print("Affiliate disclosure audit failed:")
        print("\n".join(f"- {issue}" for issue in issues))
        return 1
    print(f"Verified current, non-duplicated affiliate disclosures across {len(pages)} public HTML files.")
    return 0

if __name__ == "__main__":
    sys.exit(main())
