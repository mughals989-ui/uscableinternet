#!/usr/bin/env python3
"""Add the site's AdSense verification tag to content pages before deployment."""
from pathlib import Path
import re
import sys

TAG = '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9881297789589296" crossorigin="anonymous"></script>'
EXCLUDED = {"404.html", "check-address.html", "speed-test.html"}
ROOT = Path(__file__).resolve().parents[1]

updated = 0
already = 0
errors = []
for path in ROOT.rglob("*.html"):
    if any(part.startswith(".") or part == "_site" for part in path.relative_to(ROOT).parts):
        continue
    if path.relative_to(ROOT).as_posix() in EXCLUDED:
        continue
    content = path.read_text(encoding="utf-8")
    if "ca-pub-9881297789589296" in content:
        already += 1
        continue
    match = re.search(r"</head\\s*>", content, flags=re.IGNORECASE)
    if not match:
        errors.append(str(path.relative_to(ROOT)))
        continue
    content = content[:match.start()] + TAG + "\\n" + content[match.start():]
    path.write_text(content, encoding="utf-8")
    updated += 1

if errors:
    print("AdSense injection failed: pages missing </head>:", ", ".join(errors))
    sys.exit(1)
if updated == 0 and already == 0:
    print("AdSense injection failed: no eligible HTML pages found.")
    sys.exit(1)
print(f"AdSense verification tag present on {updated} updated pages; {already} already contained it.")
