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
