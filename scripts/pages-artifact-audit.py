#!/usr/bin/env python3
"""Verify the built Pages artifact contains public site files, not repository internals."""
from pathlib import Path
import argparse
import sys

BLOCKED_ROOTS = ("cloudflare", "data", "docs", "scripts", "tests")
REQUIRED_PUBLIC_FILES = ("index.html", "sitemap.xml", "robots.txt", "rural-lead-form.js", "form-enhancements.js")
REQUIRED_PROTECTED_ADMIN = "admin/stats/index.html"

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site-dir", default="_site", help="Built GitHub Pages output directory")
    args = parser.parse_args()
    site = Path(args.site_dir)

    if not site.is_dir():
        print(f"Pages artifact directory not found: {site}")
        return 1

    issues = []
    for relative in REQUIRED_PUBLIC_FILES:
        if not (site / relative).is_file():
            issues.append(f"required public file missing: {relative}")

    for relative in BLOCKED_ROOTS:
        if (site / relative).exists():
            issues.append(f"internal repository directory leaked into Pages output: {relative}/")

    if not (site / REQUIRED_PROTECTED_ADMIN).is_file():
        issues.append(f"Access-protected CRM interface missing from Pages output: {REQUIRED_PROTECTED_ADMIN}")

    if issues:
        print("GitHub Pages artifact boundary audit failed:")
        print("\n".join(f"- {issue}" for issue in issues))
        return 1

    print("GitHub Pages artifact boundary passed: internal source directories excluded; public site and protected admin entrypoint retained.")
    return 0

if __name__ == "__main__":
    sys.exit(main())
