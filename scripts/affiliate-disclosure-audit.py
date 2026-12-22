#!/usr/bin/env python3
"""Fail the build if any public page denies the site's current affiliate relationship."""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
STALE_PHRASES = (
    "do not currently participate in affiliate programs",
    "do not currently participate in affiliate",
    "do not participate in affiliate programs",
    "we have no affiliate programs",
)

def main() -> int:
    pages = sorted(path for path in ROOT.rglob("*.html") if ".git" not in path.parts and "_site" not in path.parts)
    issues = []
    for path in pages:
        if "admin" in path.relative_to(ROOT).parts:
            continue
        content = path.read_text(encoding="utf-8", errors="replace").lower()
        for phrase in STALE_PHRASES:
            if phrase in content:
                issues.append(f"{path.relative_to(ROOT)}: outdated affiliate statement: {phrase}")
    if issues:
        print("Outdated affiliate disclosures found:")
        print("\n".join(f"- {issue}" for issue in issues))
        return 1
    print(f"Verified current affiliate disclosures across {len(pages)} public HTML files.")
    return 0

if __name__ == "__main__":
    sys.exit(main())
