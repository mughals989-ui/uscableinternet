#!/usr/bin/env python3
"""Download externally hosted HTML images, convert them to WebP, and normalize image markup.
Also covers the added Mediacom, Breezeline, and TDS television-provider wordmarks."""
from __future__ import annotations
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.parse import urlsplit
from io import BytesIO
from hashlib import sha256
from html import unescape
import re
import sys

from PIL import Image, ImageOps
import cairosvg

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets" / "self-hosted"
ASSETS.mkdir(parents=True, exist_ok=True)
IMAGE_TAG = re.compile(r"<img\b[^>]*>", re.I)
SOURCE_TAG = re.compile(r"<source\b[^>]*>", re.I)
ATTR = re.compile(r"""([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))""")
TARGET_HOSTS = {
    "images.pexels.com", "images.squarespace-cdn.com", "www.earthlink.net",
    "earthlink.net", "upload.wikimedia.org", "img.logo.dev", "cdn.brandfetch.io",
}
RENAMES = {
    "hughesnet.png": "hughesnet.png",
    "sling-tv.png": "sling-tv.png",
    "frndly-tv.png": "frndly-tv.png",
}
ALT_HINTS = {
    "earthlink": "EarthLink logo",
    "quantum": "Quantum Fiber logo",
    "tds": "TDS Telecom logo",
    "att": "AT&T logo",
    "verizon": "Verizon logo",
    "spectrum": "Spectrum logo",
    "xfinity": "Xfinity logo",
    "mediacom": "Mediacom logo",
    "breezeline": "Breezeline logo",
    "wow": "WOW! logo",
    "metronet": "Metronet logo",
    "brightspeed": "Brightspeed logo",
    "astound": "Astound Broadband logo",
    "ziply": "Ziply Fiber logo",
    "kinetic": "Kinetic Fiber logo",
    "google": "Google Fiber logo",
    "frontier": "Frontier Fiber logo",
    "hughesnet": "Hughesnet logo",
    "sling": "Sling TV logo",
    "frndly": "Frndly TV logo",
}

def attrs(tag: str) -> dict[str, str]:
    return {m.group(1).lower(): next((x for x in m.groups()[1:] if x is not None), "") for m in ATTR.finditer(tag)}

def set_attr(tag: str, name: str, value: str) -> str:
    pat = re.compile(r"(\b" + re.escape(name) + r"\s*=\s*)(?:\"[^\"]*\"|'[^']*'|[^\s>]+)", re.I)
    if pat.search(tag):
        return pat.sub(lambda m: m.group(1) + '"' + value.replace('"', "&quot;") + '"', tag, count=1)
    return tag[:-1] + f' {name}="{value.replace(chr(34), "&quot;")}"' + tag[-1:]

def remove_attr(tag: str, name: str) -> str:
    return re.sub(r"\s+" + re.escape(name) + r"\s*=\s*(?:\"[^\"]*\"|'[^']*'|[^\s>]+)", "", tag, flags=re.I)

def fetch_image(url: str) -> tuple[Image.Image, str]:
    req = Request(url, headers={
        "User-Agent": "Mozilla/5.0 (compatible; USCableInternetImageSelfHost/1.0)",
        "Accept": "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
        "Referer": "https://uscableinternet.com/",
    })
    with urlopen(req, timeout=45) as response:
        raw = response.read()
        content_type = response.headers.get("Content-Type", "").lower()
    if "svg" in content_type or urlsplit(url).path.lower().endswith(".svg") or raw.lstrip().startswith(b"<svg") or b"<svg" in raw[:1000]:
        raw = cairosvg.svg2png(bytestring=raw, output_width=1200)
    im = Image.open(BytesIO(raw))
    im = ImageOps.exif_transpose(im)
    im.load()
    return im, content_type

def output_for(url: str) -> tuple[str, int, int]:
    parts = urlsplit(url)
    canonical = parts.scheme + "://" + parts.netloc.lower() + parts.path
    digest = sha256(canonical.encode("utf-8")).hexdigest()[:16]
    path = ASSETS / f"image-{digest}.webp"
    if not path.exists():
        im, _ = fetch_image(url)
        im.thumbnail((1800, 1800), Image.Resampling.LANCZOS)
        if im.mode not in ("RGB", "RGBA"):
            im = im.convert("RGBA" if "A" in im.getbands() else "RGB")
        im.save(path, "WEBP", quality=86, method=6, optimize=True)
    with Image.open(path) as im:
        return "/" + path.relative_to(ROOT).as_posix(), im.width, im.height

def local_dimensions(src: str, page: Path):
    parts = urlsplit(src)
    path = ROOT / unescape(parts.path).lstrip("/") if parts.path.startswith("/") else page.parent / unescape(parts.path)
    if not path.is_file():
        return None
    try:
        with Image.open(path) as im:
            return im.width, im.height
    except Exception:
        return None

def alt_for(src: str, existing: str) -> str:
    if existing.strip():
        return existing.strip()
    low = src.lower()
    for key, hint in ALT_HINTS.items():
        if key in low:
            return hint
    if "pexels" in low or "self-hosted/image-" in low:
        return "Home internet and connectivity editorial photo"
    return "Provider logo"

def main() -> int:
    # Rename the three legacy filenames and update every text reference.
    for old, new in RENAMES.items():
        old_path, new_path = ROOT / old, ROOT / new
        if old_path.exists() and not new_path.exists():
            old_path.rename(new_path)
        for page in ROOT.rglob("*"):
            if not page.is_file() or page.suffix.lower() not in {".html", ".js", ".css", ".py", ".xml", ".json", ".txt"}:
                continue
            if any(part in {".git", "_site"} for part in page.parts):
                continue
            try:
                content = page.read_text(encoding="utf-8")
            except Exception:
                continue
            updated = content.replace(old, new)
            if old == "sling-tv.png":
                updated = updated.replace("sling-tv.png", new)
            if updated != content:
                page.write_text(updated, encoding="utf-8")

    cache: dict[str, tuple[str, int, int]] = {}
    failed: list[str] = []
    changed_pages = 0
    external_count = 0
    for page in sorted(ROOT.rglob("*.html")):
        if any(part in {".git", "_site"} for part in page.parts):
            continue
        original = page.read_text(encoding="utf-8")
        updated = original

        def process_img(match):
            nonlocal external_count
            tag = match.group(0)
            a = attrs(tag)
            src = unescape(a.get("src", "")).strip()
            if not src:
                return tag
            parts = urlsplit(src)
            if parts.scheme in ("http", "https") and parts.netloc:
                host = parts.netloc.lower()
                if host not in TARGET_HOSTS and not any(host.endswith("." + d) for d in TARGET_HOSTS):
                    # Keep other remote images visible in the report; this task targets the listed hotlink sources.
                    return tag
                try:
                    if src not in cache:
                        cache[src] = output_for(src)
                    local, width, height = cache[src]
                    tag = set_attr(tag, "src", local)
                    tag = remove_attr(tag, "srcset")
                    tag = remove_attr(tag, "sizes")
                    tag = set_attr(tag, "width", str(width))
                    tag = set_attr(tag, "height", str(height))
                    tag = set_attr(tag, "alt", alt_for(src, a.get("alt", "")))
                    external_count += 1
                    return tag
                except Exception as exc:
                    failed.append(f"{page.relative_to(ROOT)}: {src} ({exc})")
                    return tag
            dims = local_dimensions(src, page)
            if dims:
                if not a.get("width"):
                    tag = set_attr(tag, "width", str(dims[0]))
                if not a.get("height"):
                    tag = set_attr(tag, "height", str(dims[1]))
            if not a.get("alt", "").strip():
                tag = set_attr(tag, "alt", alt_for(src, a.get("alt", "")))
            return tag

        updated = IMAGE_TAG.sub(process_img, updated)
        # Picture/source srcsets are discarded so no responsive candidate can re-hotlink the old host.
        updated = SOURCE_TAG.sub(lambda m: remove_attr(m.group(0), "srcset"), updated)
        if updated != original:
            page.write_text(updated, encoding="utf-8")
            changed_pages += 1

    if failed:
        print("Image downloads/conversions failed:", file=sys.stderr)
        print("\n".join(failed), file=sys.stderr)
        return 1
    remaining = []
    for page in ROOT.rglob("*.html"):
        if any(part in {".git", "_site"} for part in page.parts):
            continue
        content = page.read_text(encoding="utf-8", errors="replace")
        for m in IMAGE_TAG.finditer(content):
            src = attrs(m.group(0)).get("src", "")
            if urlsplit(unescape(src)).netloc.lower() in TARGET_HOSTS:
                remaining.append(f"{page.relative_to(ROOT)}: {src}")
    if remaining:
        print("External image URLs remain:", *remaining, sep="\n", file=sys.stderr)
        return 1
    print(f"Self-hosted {external_count} image references into compressed WebP files; updated {changed_pages} HTML pages.")
    print(f"WebP files created or reused: {len(list(ASSETS.glob('*.webp')))}")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
