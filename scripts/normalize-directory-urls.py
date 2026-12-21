#!/usr/bin/env python3
"""Normalize internal URLs that resolve to directory index pages."""
from pathlib import Path
import json
import re
from urllib.parse import urlsplit, urlunsplit

ROOT = Path(__file__).resolve().parents[1]
SITE_HOSTS = {"uscableinternet.com", "www.uscableinternet.com"}
HREF_RE = re.compile(r"""(?P<prefix>\s+href\s*=\s*)(?P<quote>["'])(?P<value>.*?)\2""", re.I | re.S)
META_RE = re.compile(r"<meta\b[^>]*>", re.I)
CONTENT_RE = re.compile(r"""(?P<prefix>\s+content\s*=\s*)(?P<quote>["'])(?P<value>.*?)\2""", re.I | re.S)
JSONLD_RE = re.compile(r"(<script\b(?=[^>]*type=['\"]application/ld\+json['\"])[^>]*>)([\s\S]*?)(</script\s*>)", re.I)
LOC_RE = re.compile(r"(<loc>)(.*?)(</loc>)", re.I | re.S)

def directory_routes():
    routes = set()
    for index in ROOT.rglob("index.html"):
        if any(part in {".git", "_site"} for part in index.parts):
            continue
        relative = index.parent.relative_to(ROOT).as_posix()
        if relative != ".":
            routes.add("/" + relative.strip("/"))
    return routes

def normalize_url(value, routes):
    parsed = urlsplit(value)
    if parsed.scheme or parsed.netloc:
        if parsed.netloc.lower() not in SITE_HOSTS:
            return value
        absolute = True
        path = parsed.path
    elif value.startswith("/"):
        absolute = False
        path = parsed.path
    else:
        return value
    route = path.rstrip("/")
    # Google currently indexes these four core hubs at their no-trailing-slash
    # URLs. Keep every internal link, canonical/og:url, and sitemap entry aligned
    # with that observed URL format instead of adding a slash during CI builds.
    core_no_slash_routes = {"/internet", "/fiber", "/tv", "/wireless"}
    if route in core_no_slash_routes and path.endswith("/") and path != "/":
        path = route
        if absolute:
            return urlunsplit((parsed.scheme, parsed.netloc, path, parsed.query, parsed.fragment))
        return urlunsplit(("", "", path, parsed.query, parsed.fragment))
    if route in routes and route not in core_no_slash_routes and path and path != "/" and not path.endswith("/"):
        path += "/"
        if absolute:
            return urlunsplit((parsed.scheme, parsed.netloc, path, parsed.query, parsed.fragment))
        return urlunsplit(("", "", path, parsed.query, parsed.fragment))
    return value

def normalize_json(value, routes):
    if isinstance(value, str):
        return normalize_url(value, routes)
    if isinstance(value, list):
        return [normalize_json(item, routes) for item in value]
    if isinstance(value, dict):
        return {key: normalize_json(item, routes) for key, item in value.items()}
    return value

def normalize_html(source, routes):
    changes = 0
    def replace_href(match):
        nonlocal changes
        value = match.group("value")
        updated = normalize_url(value, routes)
        if updated != value:
            changes += 1
        return match.group("prefix") + match.group("quote") + updated + match.group("quote")
    source = HREF_RE.sub(replace_href, source)

    def replace_og_url(match):
        nonlocal changes
        tag = match.group(0)
        if not re.search(r"""\bproperty\s*=\s*["']og:url["']""", tag, re.I):
            return tag
        def replace_content(attr):
            nonlocal changes
            value = attr.group("value")
            updated = normalize_url(value, routes)
            if updated != value:
                changes += 1
            return attr.group("prefix") + attr.group("quote") + updated + attr.group("quote")
        return CONTENT_RE.sub(replace_content, tag)
    source = META_RE.sub(replace_og_url, source)

    def replace_jsonld(match):
        nonlocal changes
        try:
            original = json.loads(match.group(2).strip())
        except json.JSONDecodeError:
            return match.group(0)
        updated = normalize_json(original, routes)
        if updated != original:
            changes += 1
            return match.group(1) + json.dumps(updated, ensure_ascii=False, separators=(",", ":")) + match.group(3)
        return match.group(0)
    return JSONLD_RE.sub(replace_jsonld, source), changes

def main():
    routes = directory_routes()
    html_files = sorted(path for path in ROOT.rglob("*.html") if not any(part in {".git", "_site"} for part in path.parts))
    changed_files = changed_refs = 0
    for path in html_files:
        original = path.read_text(encoding="utf-8", errors="replace")
        updated, count = normalize_html(original, routes)
        if updated != original:
            path.write_text(updated, encoding="utf-8")
            changed_files += 1
            changed_refs += count
    sitemap = ROOT / "sitemap.xml"
    sitemap_changes = 0
    if sitemap.is_file():
        original = sitemap.read_text(encoding="utf-8")
        def replace_loc(match):
            nonlocal sitemap_changes
            value = match.group(2)
            updated = normalize_url(value, routes)
            if updated != value:
                sitemap_changes += 1
            return match.group(1) + updated + match.group(3)
        updated = LOC_RE.sub(replace_loc, original)
        if updated != original:
            sitemap.write_text(updated, encoding="utf-8")
    print(f"Directory URL normalizer: {len(routes)} directory routes; {changed_refs} HTML URL references changed across {changed_files}/{len(html_files)} pages; {sitemap_changes} sitemap URLs changed.")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
