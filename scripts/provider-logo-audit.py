#!/usr/bin/env python3
"""Audit local provider-logo <img> references for real image bytes and useful alt text."""
from __future__ import annotations
import re
import sys
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parents[1]
IMG_RE = re.compile(r"<img\b[^>]*>", re.I | re.S)
ATTR_RE = re.compile(r"\b([\w:-]+)\s*=\s*(["'])(.*?)\2", re.I | re.S)
MAGIC = (
    (b"\x89PNG\r\n\x1a\n", "PNG"), (b"\xff\xd8\xff", "JPEG"),
    (b"GIF87a", "GIF"), (b"GIF89a", "GIF"), (b"RIFF", "WebP"),
    (b"BM", "BMP"), (b"\x00\x00\x01\x00", "ICO"),
)

def attrs(tag: str) -> dict[str, str]:
    return {m.group(1).lower(): m.group(3).strip() for m in ATTR_RE.finditer(tag)}

def image_format(path: Path) -> str | None:
    try:
        head = path.read_bytes()[:16]
    except OSError:
        return None
    for magic, label in MAGIC:
        if head.startswith(magic):
            if label == "WebP" and head[8:12] != b"WEBP":
                continue
            return label
    if head.lstrip().startswith(b"<svg") or (head.startswith(b"<?xml") and b"<svg" in head[:512]):
        return "SVG"
    return None

def main() -> int:
    errors: list[str] = []
    checked = 0
    for page in sorted(ROOT.rglob("*.html")):
        if any(part.startswith(".") for part in page.relative_to(ROOT).parts):
            continue
        try:
            html = page.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        for tag in IMG_RE.findall(html):
            a = attrs(tag)
            src = a.get("src", "")
            if not src:
                continue
            parsed = urlparse(src)
            if parsed.scheme in {"http", "https", "data"} or src.startswith("//"):
                continue
            checked += 1
            if not a.get("alt", ""):
                errors.append(f"{page.relative_to(ROOT)}: missing alt text: {src}")
            pathpart = unquote(parsed.path).split("?", 1)[0]
            pathpart = re.sub(r"^/cdn-cgi/image/[^/]+/", "/", pathpart)
            target = (ROOT / pathpart.lstrip("/")) if pathpart.startswith("/") else (page.parent / pathpart)
            target = target.resolve()
            if not target.is_file():
                errors.append(f"{page.relative_to(ROOT)}: missing local image: {src}")
                continue
            fmt = image_format(target)
            if not fmt:
                errors.append(f"{page.relative_to(ROOT)}: file is not an image by signature: {src}")
                continue
            if fmt == "ICO" or target.suffix.lower() == ".ico" or "favicon" in target.name.lower():
                errors.append(f"{page.relative_to(ROOT)}: favicon used as an image/logo: {src}")
    print(f"Checked {checked} local image references; {len(errors)} errors.")
    for issue in errors:
        print("ERROR:", issue)
    return 1 if errors else 0

if __name__ == "__main__":
    sys.exit(main())
