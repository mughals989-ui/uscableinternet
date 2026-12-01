#!/usr/bin/env python3
"""Keep clean provider directory routes synchronized with their root HTML source pages."""
from pathlib import Path
import argparse
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
SOURCE_RE = re.compile(r"^internet-providers-[a-z0-9-]+\\.html$", re.I)


def normalized_source(source: Path) -> str:
    slug = source.stem
    canonical = f"https://uscableinternet.com/{slug}"
    html = source.read_text(encoding="utf-8")
    canonical_tag = f'<link rel="canonical" href="{canonical}">'
    pattern = re.compile(r'<link\\b(?=[^>]*\\brel=["\\']canonical["\\'])[^>]*>', re.I)
    if pattern.search(html):
        html = pattern.sub(canonical_tag, html)
    else:
        html = re.sub(r"</head>", canonical_tag + "\\n</head>", html, count=1, flags=re.I)
    og_pattern = re.compile(r'<meta\\b(?=[^>]*\\bproperty=["\\']og:url["\\'])[^>]*>', re.I)
    og_tag = f'<meta property="og:url" content="{canonical}">'
    if og_pattern.search(html):
        html = og_pattern.sub(og_tag, html)
    return html


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pages", nargs="*", help="Root provider HTML pages changed in this PR")
    args = parser.parse_args()
    if args.pages:
        sources = [ROOT / p for p in args.pages]
    else:
        sources = sorted(ROOT.glob("internet-providers-*.html"))
    changed = 0
    errors = []
    for source in sources:
        if not SOURCE_RE.match(source.name) or source.parent != ROOT:
            errors.append(f"Not a root provider page: {source}")
            continue
        if not source.is_file():
            errors.append(f"Source page not found: {source}")
            continue
        target = ROOT / source.stem / "index.html"
        target.parent.mkdir(parents=True, exist_ok=True)
        content = normalized_source(source)
        if not target.exists() or target.read_text(encoding="utf-8") != content:
            target.write_text(content, encoding="utf-8")
            changed += 1
    if errors:
        print("\\n".join(errors))
        return 1
    print(f"Checked {len(sources)} provider source page(s); synchronized {changed} clean route copy/copies.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
