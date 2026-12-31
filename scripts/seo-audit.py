#!/usr/bin/env python3
"""Sitewide static SEO/link audit for USCableInternet.com, including JSON-LD and sitemap integrity."""
import importlib.util
from html.parser import HTMLParser
import json
from pathlib import Path
from urllib.parse import urlparse, unquote
import re
import sys
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
SITE_HOSTS = {"uscableinternet.com", "www.uscableinternet.com"}
# Google currently indexes these core section hubs at their no-trailing-slash URLs.
CORE_NO_SLASH_ROUTES = {"/internet", "/fiber", "/tv", "/wireless"}
# These section hubs are generated during the GitHub Pages build, after the standalone SEO workflow checks source HTML.
GENERATED_ROOT_ROUTES = {"/rural-internet/", "/moving/", "/home-security/", "/utilities/"}

class PageParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title = []
        self.description = []
        self.og_urls = []
        self.og_images = []
        self.in_title = False
        self.in_head = False
        self.svg_depth = 0
        self.images_missing_alt = 0
        self.images = []
        self.content_image_count = 0
        self.image_attribute_issues = []
        self.mojibake = []
        self.canonicals = []
        self.h1 = 0
        self.main = 0
        self.ids = set()
        self.links = []
        self.heading_levels = []
        self.blocking_scripts = []
        self.robots = []
        self.sponsored_links = []
        self.legacy_affiliate_disclosure = False
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "head":
            self.in_head = True
        if tag == "svg":
            self.svg_depth += 1
        if tag == "title" and self.in_head and self.svg_depth == 0:
            self.in_title = True
        if tag == "meta" and (a.get("name") or "").lower() == "description":
            self.description.append((a.get("content") or "").strip())
        if tag == "meta" and (a.get("property") or "").lower() == "og:url":
            self.og_urls.append((a.get("content") or "").strip())
        if tag == "meta" and (a.get("property") or "").lower() == "og:image":
            self.og_images.append((a.get("content") or "").strip())
        if tag == "img":
            self.images.append(a.get("src", ""))
            if "alt" not in a:
                self.images_missing_alt += 1
            if not a.get("width") or not a.get("height"):
                self.image_attribute_issues.append(f"image {len(self.images)} is missing intrinsic width/height")
            if (a.get("decoding") or "").lower() != "async":
                self.image_attribute_issues.append(f"image {len(self.images)} is missing decoding=async")
            # Provider logos are small interface marks, not editorial/content images.
            # They should be lazy-loaded and must not be treated as the page's LCP image.
            is_provider_logo = "provider-logo" in (a.get("class") or "").lower().split()
            if not is_provider_logo:
                self.content_image_count += 1
                image_number = self.content_image_count
                is_lcp_image = image_number == 1 and (a.get("fetchpriority") or "").lower() == "high"
                expected_loading = "eager" if is_lcp_image else "lazy"
                if (a.get("loading") or "").lower() != expected_loading:
                    self.image_attribute_issues.append(f"content image {image_number} should use loading={expected_loading}")
                if (a.get("fetchpriority") or "").lower() == "high" and (a.get("loading") or "").lower() != "eager":
                    self.image_attribute_issues.append(f"content image {image_number} with fetchpriority=high must use loading=eager")
        if re.fullmatch(r"h[1-6]", tag):
            self.heading_levels.append(int(tag[1]))
        if tag == "script" and a.get("src") and not ({"async", "defer"} & set(a)) and (a.get("type") or "").lower() != "module":
            self.blocking_scripts.append(a.get("src"))
        if tag == "h1":
            self.h1 += 1
        if tag == "main":
            self.main += 1
        if a.get("id"):
            self.ids.add(a["id"])
        if tag == "link" and "canonical" in (a.get("rel") or "").lower().split():
            self.canonicals.append(a.get("href", ""))
        if tag == "meta" and (a.get("name") or "").lower() == "robots":
            self.robots.append(a.get("content", ""))
        if tag == "a" and a.get("href"):
            self.links.append(a["href"])
            rel = (a.get("rel") or "").lower().split()
            if "sponsored" in rel:
                self.sponsored_links.append((a["href"], rel))
    def handle_endtag(self, tag):
        if tag == "title" and self.in_title:
            self.in_title = False
        if tag == "svg" and self.svg_depth:
            self.svg_depth -= 1
        if tag == "head":
            self.in_head = False
    def handle_data(self, data):
        if self.in_title:
            self.title.append(data)

def parse_page(path):
    p = PageParser()
    try:
        html = path.read_text(encoding="utf-8", errors="replace")
        if re.search(r"some links may be affiliate links|may earn a commission at no extra cost|may earn commissions from (?:some )?providers listed", html, re.I):
            p.legacy_affiliate_disclosure = True
        # C1 control bytes in HTML strongly suggest UTF-8 text decoded with the wrong charset.
        if re.search(r"[\x80-\x9f]", html):
            p.mojibake.append("unexpected C1 control character(s)")
        for marker in ("â€", "â†", "âœ", "â", "Â©", "Ï\u008f", "â\u008c"):
            if marker in html:
                p.mojibake.append(repr(marker))
        p.feed(html)
    except Exception as e:
        print(f"ERROR: cannot parse {path.relative_to(ROOT)}: {e}")
        return None
    return p

# Meta-refresh stubs, as {"old-page.html": "https://uscableinternet.com/new-page/"}.
LEGACY_REDIRECTS = {}

def url_to_file(pathpart):
    pathpart = unquote(pathpart.split("?", 1)[0])
    if not pathpart or pathpart == "/":
        return ROOT / "index.html"
    rel = pathpart.lstrip("/")
    candidate = ROOT / rel
    # Prefer the clean directory route over a same-slug legacy .html alias.
    if not Path(rel).suffix:
        clean_index = ROOT / rel / "index.html"
        if clean_index.is_file():
            return clean_index
    if rel.endswith("/"):
        rel += "index.html"
    candidate = ROOT / rel
    if candidate.is_file():
        return candidate
    if not Path(rel).suffix:
        candidate = ROOT / (rel + ".html")
        if candidate.is_file():
            return candidate
    return candidate

def main():
    html_files = sorted(path for path in ROOT.rglob("*.html") if ".git" not in path.parts and "_site" not in path.parts)
    directory_routes = {"/" + path.parent.relative_to(ROOT).as_posix() for path in html_files if path.name == "index.html" and path.parent != ROOT}
    pages = {}
    errors = []
    warnings = []
    title_owners = {}
    description_owners = {}
    affiliate_config = json.loads((ROOT / "data/home-security-affiliates.json").read_text(encoding="utf-8"))
    allowed_affiliate_urls = {str(item.get("affiliate_url") or "").strip() for item in affiliate_config.values() if str(item.get("affiliate_url") or "").strip()}
    # Approved noindex pages are expected; unexpected noindex directives remain warnings.
    expected_noindex = {
        "admin/stats/index.html",
        "recommendation-request/index.html",
        "att-fiber-plans.html",
        "xfinity-internet-plans.html",
        "internet-providers-montgomery-al.html",
        "internet-providers-montgomery-al/index.html",
        "internet-providers-tuscaloosa-al.html",
        "internet-providers-tuscaloosa-al/index.html",
        "internet-providers-mobile-al.html",
        "internet-providers-mobile-al/index.html",
        "internet-providers-huntsville-al.html",
        "internet-providers-huntsville-al/index.html",
        "internet-providers-birmingham-al.html",
        "internet-providers-birmingham-al/index.html",
    }
    # Template pages withheld from search by scripts/apply-index-quality.py.
    spec = importlib.util.spec_from_file_location("apply_index_quality", ROOT / "scripts/apply-index-quality.py")
    index_quality = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(index_quality)
    expected_noindex |= {f"{path}/index.html" for path in index_quality.held_back_paths()}
    # These important hubs need physical clean directory index files, not only
    # extensionless aliases to root-level .html files.
    required_clean_directory_routes = {
        "blog.html": "blog/index.html",
        "streaming.html": "streaming/index.html",
        "broadband-facts-label-checklist.html": "broadband-facts-label-checklist/index.html",
    }
    for source_name, clean_name in required_clean_directory_routes.items():
        if not (ROOT / source_name).is_file():
            errors.append(f"required clean-route source page is missing: {source_name}")
        if not (ROOT / clean_name).is_file():
            errors.append(f"required clean directory index is missing: {clean_name}")
    for path in html_files:
        p = parse_page(path)
        if p is None:
            continue
        pages[path] = p
        for previous, current in zip(p.heading_levels, p.heading_levels[1:]):
            if current > previous + 1:
                errors.append(f"{path.relative_to(ROOT)}: heading hierarchy skips H{previous + 1} (H{previous} followed by H{current})")
        if p.blocking_scripts:
            warnings.append(f"{path.relative_to(ROOT)}: render-blocking external script(s): {p.blocking_scripts}")
        name = path.name
        relative = path.relative_to(ROOT)
        html_source = path.read_text(encoding="utf-8", errors="replace")
        footer_blocks = re.findall(r"<footer\b[^>]*>[\s\S]*?</footer\s*>", html_source, re.I)
        for footer_number, footer_html in enumerate(footer_blocks, start=1):
            for level, attrs in re.findall(r"<h([1-6])\b([^>]*)>", footer_html, re.I):
                if level != "2" or not re.search(r"""\bclass\s*=\s*["'][^"']*\bfooter-heading\b""", attrs, re.I):
                    errors.append(f"{relative}: footer {footer_number} headings must all be H2.footer-heading")
        if relative.as_posix() == "internet.html" and (ROOT / "internet" / "index.html").is_file():
            errors.append("internet.html conflicts with the clean /internet directory route; remove the legacy stub")
        if relative.as_posix() in LEGACY_REDIRECTS:
            target_url = LEGACY_REDIRECTS[relative.as_posix()]
            target_path = urlparse(target_url).path
            if len(p.canonicals) != 1 or p.canonicals[0].rstrip("/") != target_url.rstrip("/"):
                errors.append(f"{relative}: legacy redirect canonical does not match {target_url}")
            if not any("noindex" in value.lower() for value in p.robots):
                errors.append(f"{relative}: legacy redirect must be marked noindex")
            if f'http-equiv="refresh" content="0;url={target_path}"' not in html_source:
                errors.append(f"{relative}: missing immediate meta-refresh redirect to {target_path}")
            if f'window.location.replace("{target_path}"' not in html_source:
                errors.append(f"{relative}: missing JavaScript redirect fallback to {target_path}")
            continue
        if 'id="uci-analytics-bootstrap"' in html_source:
            if 'var id = "G-ZPV8JCZYVZ";' not in html_source:
                errors.append(f"{relative}: analytics bootstrap must use the active GA4 measurement ID")
            if "window.uciAnalyticsGranted = true;" not in html_source:
                errors.append(f"{relative}: GA4 must remain enabled without a cookie banner")
            if "G-5VCZGZE76Q" in html_source:
                errors.append(f"{relative}: legacy GA4 measurement ID found in generated HTML")
            if 'function loadGoogleAnalytics()' not in html_source or 'window.addEventListener("load", scheduleGoogleAnalytics' not in html_source:
                errors.append(f"{relative}: GA4 must load after the page load event to limit initial main-thread work")
            if 'window.requestIdleCallback(loadGoogleAnalytics, { timeout: 5000 })' not in html_source or '}, 8000);' not in html_source:
                errors.append(f"{relative}: GA4 loader must wait for browser idle after the initial mobile interaction window")
            if not re.search(r"<link\b[^>]*rel=['\"](?:icon|shortcut icon)['\"]", html_source, re.IGNORECASE):
                errors.append(f"{relative}: missing site favicon link")
            if 'color:#64748b' in html_source:
                errors.append(f"{relative}: legacy low-contrast muted text color remains")
        if "cookie-consent.js" in html_source or "uci-cookie-banner" in html_source:
            errors.append(f"{relative}: removed cookie banner code is still present")
        if not re.search(r'<link\b[^>]*href=["\']/accessibility\.css(?:\?[^"\']*)?["\']', html_source, re.I):
            errors.append(f"{relative}: missing shared accessibility stylesheet")
        if 'class="nav-toggle" type="button"' not in html_source or 'id="primary-navigation"' not in html_source:
            errors.append(f"{relative}: shared mobile navigation toggle or navigation target is missing")
        if len(re.findall(r'<script\s+defer\s+src=["\']/navigation\.js(?:\?[^"\']*)?["\']\s*>\s*</script>', html_source, re.I)) != 1:
            errors.append(f"{relative}: expected exactly one deferred mobile navigation script include")
        if 'class="skip-link" href="#main-content"' not in html_source:
            errors.append(f"{relative}: missing accessible skip-to-content link")
        if not re.search(r'\bid=["\']main-content["\']', html_source, re.I):
            errors.append(f"{relative}: skip-to-content link target is missing")
        for affiliate_href, affiliate_rel in p.sponsored_links:
            if affiliate_href not in allowed_affiliate_urls:
                errors.append(f"{relative}: sponsored link is not present in the approved affiliate configuration: {affiliate_href}")
            if "nofollow" not in affiliate_rel:
                errors.append(f"{relative}: configured affiliate link is missing rel=nofollow: {affiliate_href}")
        social_meta = (
            ("property", "og:title"), ("property", "og:description"),
            ("property", "og:type"), ("property", "og:image"),
            ("property", "og:site_name"), ("name", "twitter:card"),
            ("name", "twitter:title"), ("name", "twitter:description"),
            ("name", "twitter:image"),
        )
        for attr, key in social_meta:
            pattern = r"""<meta\b(?=[^>]*\b""" + attr + r"""\s*=\s*["']""" + re.escape(key) + r"""["'])[^>]*\bcontent\s*=\s*(["'])(.*?)\1"""
            match = re.search(pattern, html_source, re.I)
            if not match or not match.group(2).strip():
                errors.append(f"{relative}: missing or empty social preview metadata: {key}")
        if p.legacy_affiliate_disclosure:
            errors.append(f"{relative}: outdated generic affiliate disclosure conflicts with the current direct-provider-link policy")
        if p.mojibake:
            errors.append(f"{relative}: possible text-encoding corruption: {p.mojibake}")
        # Parse every JSON-LD block instead of relying on substring checks.
        jsonld_blocks = re.findall(
            r"<script\b(?=[^>]*type=['\"]application/ld\+json['\"])[^>]*>([\s\S]*?)</script>",
            html_source,
            re.IGNORECASE,
        )
        for block_number, block in enumerate(jsonld_blocks, start=1):
            try:
                structured = json.loads(block.strip())
            except json.JSONDecodeError as exc:
                errors.append(
                    f"{relative}: JSON-LD block {block_number} is invalid JSON "
                    f"(line {exc.lineno}, column {exc.colno})"
                )
                continue
            if not isinstance(structured, (dict, list)):
                errors.append(f"{relative}: JSON-LD block {block_number} must contain an object or array")
                continue
            def check_jsonld_urls(value):
                if isinstance(value, dict):
                    for child in value.values(): check_jsonld_urls(child)
                elif isinstance(value, list):
                    for child in value: check_jsonld_urls(child)
                elif isinstance(value, str) and (value.startswith("/") or value.startswith("https://") or value.startswith("http://")):
                    parsed = urlparse(value)
                    if (not parsed.netloc or parsed.netloc.lower() in SITE_HOSTS) and parsed.path in directory_routes and not parsed.path.endswith("/") and parsed.path not in CORE_NO_SLASH_ROUTES:
                        errors.append(f"{relative}: JSON-LD URL points to a redirecting directory route; use trailing slash: {value}")
            check_jsonld_urls(structured)
            objects = structured if isinstance(structured, list) else [structured]
            for item in objects:
                if not isinstance(item, dict):
                    errors.append(f"{relative}: JSON-LD block {block_number} contains a non-object node")
                    continue
                context = item.get("@context")
                if context not in ("https://schema.org", "http://schema.org") and not (
                    isinstance(context, dict) and context.get("@vocab") in
                    ("https://schema.org/", "http://schema.org/")
                ):
                    errors.append(f"{relative}: JSON-LD block {block_number} is missing a valid Schema.org @context")
                nodes = item.get("@graph", [item])
                if not isinstance(nodes, list):
                    errors.append(f"{relative}: JSON-LD @graph in block {block_number} must be an array")
                    continue
                for node in nodes:
                    if not isinstance(node, dict) or not node.get("@type"):
                        errors.append(f"{relative}: JSON-LD block {block_number} contains a node without @type")
                        continue
                    node_types = node.get("@type", [])
                    if isinstance(node_types, str):
                        node_types = [node_types]
                    if "BreadcrumbList" in node_types:
                        entries = node.get("itemListElement")
                        if not isinstance(entries, list) or not entries:
                            errors.append(f"{relative}: BreadcrumbList must contain itemListElement entries")
                            continue
                        positions = [entry.get("position") for entry in entries if isinstance(entry, dict)]
                        if len(positions) != len(entries) or positions != list(range(1, len(entries) + 1)):
                            errors.append(f"{relative}: BreadcrumbList positions must be consecutive and start at 1")
                        if any(not entry.get("name") for entry in entries if isinstance(entry, dict)):
                            errors.append(f"{relative}: every BreadcrumbList item must have a name")
        if re.search(r'<a\b[^>]*class=["\'][^"\']*\bprovider-card\b[^"\']*["\'][^>]*>(?:(?!</a\s*>)[\s\S])*?class=["\'][^"\']*\bprovider-description\b', path.read_text(encoding="utf-8", errors="replace"), re.I):
            errors.append(f"{relative}: generated provider descriptions must not be injected inside linked provider cards")
        for src in p.images:
            if not src:
                continue
            image_url = urlparse(src)
            if image_url.scheme or image_url.netloc or src.startswith("data:"):
                continue
            image_path = unquote(image_url.path).split("?", 1)[0]
            # Cloudflare image transformations keep the original local asset after the options segment.
            # Resolve that source path for repository existence checks instead of treating the transform URL as a file.
            if image_path.startswith("/cdn-cgi/image/"):
                transformed_parts = image_path.split("/", 4)
                if len(transformed_parts) == 5 and transformed_parts[4]:
                    image_path = "/" + transformed_parts[4]
            if image_path.startswith("/"):
                image_target = ROOT / image_path.lstrip("/")
            else:
                image_target = path.parent / image_path
            if not image_target.is_file():
                errors.append(f"{relative}: local image file missing: {src}")
        if path == ROOT / "index.html":
            expected = "https://uscableinternet.com/"
        elif name == "index.html" and path.parent.name.startswith("internet-providers-"):
            expected = "https://uscableinternet.com/" + path.parent.name + "/"
        elif name == "index.html" and path.parent != ROOT:
            route = "/" + path.parent.relative_to(ROOT).as_posix()
            expected = "https://uscableinternet.com" + (route if route in CORE_NO_SLASH_ROUTES else route + "/")
        elif path.suffix == ".html" and (ROOT / path.relative_to(ROOT).with_suffix("") / "index.html").is_file():
            route = "/" + path.relative_to(ROOT).with_suffix("").as_posix()
            expected = "https://uscableinternet.com" + (route if route in CORE_NO_SLASH_ROUTES else route + "/")
        else:
            expected = {
                "att-fiber-plans.html": "https://uscableinternet.com/fiber",
                "xfinity-internet-plans.html": "https://uscableinternet.com/internet",
            }.get(name, "https://uscableinternet.com/" + path.relative_to(ROOT).with_suffix("").as_posix())
        if name == "404.html":
            if p.canonicals:
                warnings.append(f"{name}: 404 page has a canonical tag; check whether intentional")
            continue
        title = " ".join("".join(p.title).split())
        if not title:
            errors.append(f"{name}: missing title")
        else:
            canonical_key = p.canonicals[0].rstrip("/") if len(p.canonicals) == 1 else relative.as_posix()
            title_owners.setdefault(title.casefold(), {})[canonical_key] = relative.as_posix()
            if len(title) < 25 or len(title) > 65:
                warnings.append(f"{name}: title is {len(title)} characters; review the 25–65 character range")
        if len(p.description) != 1 or not p.description[0]:
            warnings.append(f"{name}: expected exactly one non-empty meta description, found {len(p.description)}")
        else:
            description = p.description[0]
            canonical_key = p.canonicals[0].rstrip("/") if len(p.canonicals) == 1 else relative.as_posix()
            description_owners.setdefault(description.casefold(), {})[canonical_key] = relative.as_posix()
            if len(description) < 70 or len(description) > 170:
                warnings.append(f"{name}: meta description is {len(description)} characters; review the 70–170 character range")
        if p.images_missing_alt:
            warnings.append(f"{name}: {p.images_missing_alt} image(s) missing an alt attribute")
        for issue in p.image_attribute_issues:
            errors.append(f"{name}: {issue}")
        if len(p.canonicals) != 1:
            errors.append(f"{name}: expected exactly one canonical, found {len(p.canonicals)}")
        elif p.canonicals[0] != expected:
            errors.append(f"{name}: canonical mismatch: {p.canonicals[0]} (expected {expected})")
        if len(p.og_urls) != 1:
            errors.append(f"{name}: expected exactly one Open Graph og:url, found {len(p.og_urls)}")
        elif len(p.canonicals) == 1 and p.og_urls[0] != p.canonicals[0]:
            errors.append(f"{name}: Open Graph og:url does not exactly match the canonical URL")
        if len(p.og_images) > 1:
            errors.append(f"{name}: expected at most one Open Graph og:image, found {len(p.og_images)}")
        for image_url in p.og_images:
            parsed_image = urlparse(image_url)
            if parsed_image.scheme not in ("", "https", "http"):
                errors.append(f"{name}: Open Graph image uses an unsupported URL scheme")
            elif parsed_image.netloc.lower() in SITE_HOSTS:
                image_target = ROOT / unquote(parsed_image.path).lstrip("/")
                if not image_target.is_file():
                    errors.append(f"{name}: Open Graph image file is missing: {parsed_image.path}")
        if p.h1 != 1:
            warnings.append(f"{name}: expected one H1, found {p.h1}")
        if path == ROOT / "index.html" and p.main != 1:
            errors.append(f"{name}: homepage must contain exactly one main landmark, found {p.main}")
        if any("noindex" in x.lower() for x in p.robots) and relative.as_posix() not in expected_noindex:
            warnings.append(f"{name}: robots meta contains noindex")
        for href in p.links:
            u = urlparse(href)
            if u.scheme and u.scheme not in {"http", "https"}:
                continue
            if u.netloc and u.netloc.lower() not in SITE_HOSTS:
                continue
            if u.path in directory_routes and not u.path.endswith("/") and u.path not in CORE_NO_SLASH_ROUTES:
                errors.append(f"{name}: internal link points to a redirecting directory URL; use trailing slash: {href}")
            if u.path.lower().endswith(".html"):
                errors.append(f"{name}: internal link still uses a .html URL; use the clean canonical URL: {href}")
                continue
            if href.startswith("//") and u.netloc not in SITE_HOSTS:
                continue
            pathpart = u.path if u.netloc else href.split("#", 1)[0]
            # Empty paths such as href="#plans" point to this page, not the homepage.
            target = path if not pathpart else url_to_file(pathpart)
            if not target.is_file():
                normalized_path = "/" + pathpart.strip("/") + "/" if pathpart else "/"
                if normalized_path in GENERATED_ROOT_ROUTES:
                    continue
                errors.append(f"{name}: internal link target missing: {href}")
                continue
            if u.fragment:
                dest = parse_page(target)
                if dest and unquote(u.fragment) not in dest.ids:
                    warnings.append(f"{name}: anchor not found: {href}")
    # Build a crawl graph from indexable pages and report orphans / excessive click depth.
    indexable_paths = {
        path for path, page in pages.items()
        if path.name != "404.html"
        and path.relative_to(ROOT).as_posix() not in LEGACY_REDIRECTS
        and not (path.suffix == ".html" and (ROOT / path.relative_to(ROOT).with_suffix("") / "index.html").is_file())
        and len(page.canonicals) == 1
        and url_to_file(urlparse(page.canonicals[0]).path) == path
        and not any("noindex" in directive.lower() for directive in page.robots)
    }
    inbound = {path: set() for path in indexable_paths}
    graph = {path: set() for path in indexable_paths}
    for source in indexable_paths:
        for href in pages[source].links:
            parsed = urlparse(href)
            if parsed.scheme and parsed.scheme not in {"http", "https"}: continue
            if parsed.netloc and parsed.netloc.lower() not in SITE_HOSTS: continue
            if not parsed.path:
                continue
            target = url_to_file(parsed.path)
            if target in indexable_paths and target != source:
                graph[source].add(target); inbound[target].add(source)
    for orphan in sorted((p for p, sources in inbound.items() if not sources and p != ROOT / "index.html"), key=lambda p:p.as_posix()):
        warnings.append(f"orphan indexable page (no inbound internal links): {orphan.relative_to(ROOT)}")
    depths = {ROOT / "index.html": 0}; queue = [ROOT / "index.html"]
    while queue:
        current = queue.pop(0)
        for target in graph.get(current, set()):
            next_depth = depths[current] + 1
            if target not in depths or next_depth < depths[target]:
                depths[target] = next_depth; queue.append(target)
    for deep_path, depth in sorted(((p,d) for p,d in depths.items() if d > 3), key=lambda item:(-item[1],item[0].as_posix())):
        warnings.append(f"indexable page is {depth} clicks from homepage (maximum target: 3): {deep_path.relative_to(ROOT)}")
    for unreachable in sorted((p for p in indexable_paths if p not in depths and p != ROOT / "index.html"), key=lambda p:p.as_posix()):
        warnings.append(f"indexable page is not reachable from homepage: {unreachable.relative_to(ROOT)}")

    # Keep joined owner lists separate to avoid nested-expression f-string syntax issues.
    for title, owners in title_owners.items():
        if len(owners) > 1:
            owner_list = ", ".join(owners.values())
            warnings.append(f"duplicate title used by {len(owners)} pages: {owner_list}")
    for description, owners in description_owners.items():
        if len(owners) > 1:
            owner_list = ", ".join(owners.values())
            warnings.append(f"duplicate meta description used by {len(owners)} pages: {owner_list}")
    internet_page = ROOT / "internet" / "index.html"
    if internet_page.exists():
        internet_text = internet_page.read_text(encoding="utf-8", errors="replace")
        faq_fiber = re.search(r"<article><h3>Is fiber internet better than cable internet\?</h3>([\s\S]*?)</article>", internet_text, re.I)
        faq_cable = re.search(r"<article><h3>Which providers offer cable internet packages\?</h3>([\s\S]*?)</article>", internet_text, re.I)
        if not faq_fiber or "Google Fiber operates" in faq_fiber.group(1) or "Fiber usually provides symmetrical or faster upload speeds" not in faq_fiber.group(1):
            errors.append("internet.html: fiber-versus-cable FAQ contains unrelated provider copy or is missing its answer")
        if not faq_cable or "Spectrum primarily delivers residential broadband" in faq_cable.group(1) or "Cable internet is offered by national and regional providers" not in faq_cable.group(1):
            errors.append("internet.html: cable-provider FAQ contains unrelated provider copy or is missing its answer")
    # TV cards must not inherit broadband-only descriptions from the shared provider enricher.
    tv_page = ROOT / "tv" / "index.html"
    if tv_page.is_file():
        tv_text = tv_page.read_text(encoding="utf-8", errors="replace").lower()
        stale_tv_copy = (
            "primarily delivers residential broadband over a hybrid fiber-coaxial cable network",
            "residential internet is primarily delivered over",
            "primarily provides residential broadband over its cable network",
            "verizon fios is a wired fiber-to-the-premises service",
            "optimum operates both cable and fiber networks",
            "mediacom xtream residential internet is primarily delivered",
            "astound broadband operates regional cable and fiber networks",
            "breezeline is a regional broadband provider",
            "wow! provides broadband in selected regional markets",
            "tds telecom provides broadband through a mix of fiber",
        )
        for phrase in stale_tv_copy:
            if phrase in tv_text:
                errors.append(f"tv.html: broadband-only provider description found in TV comparison cards: {phrase}")
        required_tv_copy = (
            "spectrum tv offers cable television packages",
            "xfinity tv offers cable television packages",
            "cox contour tv provides television packages",
            "verizon fios tv is available in selected fios markets",
        )
        for phrase in required_tv_copy:
            if phrase not in tv_text:
                errors.append(f"tv.html: expected TV-specific provider description is missing: {phrase}")

    terms_page = ROOT / "terms.html"
    if terms_page.exists():
        terms_text = terms_page.read_text(encoding="utf-8", errors="replace").lower()
        required_terms_disclosure = (
            "frontpoint consumer affiliate program",
            "qualifying new system purchases",
            "30-day risk-free trial",
            "uscableinternet is an independent comparison and referral website",
            "another company may answer some calls, and we may be compensated for qualifying calls or referrals",
            "other provider links lead directly to official provider websites",
        )
        if "we may earn commissions." in terms_text or not all(
            phrase in terms_text for phrase in required_terms_disclosure
        ):
            errors.append(
                "terms.html: compensation wording must distinguish direct provider links "
                "from qualifying phone/referral compensation"
            )
    address_js = ROOT / "address-checker.js"
    if address_js.exists() and 'streetInput.setAttribute("role", "combobox")' not in address_js.read_text(encoding="utf-8", errors="replace"):
        errors.append("address-checker.js: address autocomplete input must use the combobox role")
    crm_js = ROOT / "crm-tracking.js"
    if crm_js.exists():
        crm_text = crm_js.read_text(encoding="utf-8", errors="replace")
        if 'credentials: "omit"' not in crm_text or 'text/plain;charset=UTF-8' not in crm_text:
            errors.append("crm-tracking.js: CRM beacon must use credential-free simple CORS requests")
        if "navigator.sendBeacon" in crm_text:
            errors.append("crm-tracking.js: avoid credentialed sendBeacon requests to the cross-origin CRM collector")
    address_js = ROOT / "address-checker.js"
    if address_js.exists():
        js = address_js.read_text(encoding="utf-8", errors="replace")
        if re.search(r"""rel\s*=\s*["'][^"']*\bsponsored\b""", js, re.I):
            errors.append("address-checker.js: dynamically generated provider links are marked sponsored despite linking directly to official provider websites")
    # The editorial blog is a first-class section: require its hub and launch articles.
    blog_hub = ROOT / "blog.html"
    blog_posts = (
        ROOT / "blog" / "internet-for-apartments.html",
        ROOT / "blog" / "internet-moving-checklist.html",
        ROOT / "blog" / "router-or-internet-upgrade.html",
        ROOT / "fiber-internet-installation-checklist.html",
    )
    if not blog_hub.is_file():
        errors.append("blog.html is missing")
    else:
        hub_text = blog_hub.read_text(encoding="utf-8", errors="replace")
        expected_blog_paths = ["/" + post.relative_to(ROOT).with_suffix("").as_posix() for post in blog_posts]
        if not all(f'href="{path}"' in hub_text for path in expected_blog_paths):
            errors.append("blog.html must link to every published article")
    for post in blog_posts:
        if not post.is_file():
            errors.append(f"blog article is missing: {post.relative_to(ROOT)}")
            continue
        post_text = post.read_text(encoding="utf-8", errors="replace")
        if '"@type":"Article"' not in post_text and '"@type": "Article"' not in post_text:
            errors.append(f"{post.relative_to(ROOT)}: missing Article structured data")
            continue
        article_nodes = []
        for block in re.findall(
            r"<script\b(?=[^>]*type=['\"]application/ld\+json['\"])[^>]*>([\s\S]*?)</script>",
            post_text,
            re.IGNORECASE,
        ):
            try:
                data = json.loads(block.strip())
            except json.JSONDecodeError:
                continue
            roots = data if isinstance(data, list) else [data]
            for root_node in roots:
                if not isinstance(root_node, dict):
                    continue
                nodes = root_node.get("@graph", [root_node])
                if isinstance(nodes, list):
                    article_nodes.extend(
                        node for node in nodes
                        if isinstance(node, dict) and node.get("@type") == "Article"
                    )
        if not article_nodes:
            errors.append(f"{post.relative_to(ROOT)}: Article JSON-LD could not be parsed")
        else:
            required = ("headline", "datePublished", "author", "publisher", "mainEntityOfPage")
            for field in required:
                if not article_nodes[0].get(field):
                    errors.append(f"{post.relative_to(ROOT)}: Article structured data is missing {field}")
            expected_article_url = "https://uscableinternet.com/" + post.relative_to(ROOT).with_suffix("").as_posix()
            if article_nodes[0].get("mainEntityOfPage") != expected_article_url:
                errors.append(f"{post.relative_to(ROOT)}: Article mainEntityOfPage must match its clean canonical URL")
    for entry in (ROOT / "index.html", ROOT / "guides.html"):
        if entry.is_file() and 'href="/blog/"' not in entry.read_text(encoding="utf-8", errors="replace"):
            errors.append(f"{entry.name}: add a discoverable link to the editorial blog")

    robots_file = ROOT / "robots.txt"
    if not robots_file.is_file():
        errors.append("robots.txt is missing")
    else:
        robots_text = robots_file.read_text(encoding="utf-8", errors="replace")
        if not re.search(r"(?im)^\s*User-agent:\s*\*\s*$", robots_text):
            errors.append("robots.txt must include a wildcard User-agent group")
        if not re.search(r"(?im)^\s*Allow:\s*/\s*$", robots_text):
            errors.append("robots.txt must allow crawling of the public site")
        if "https://uscableinternet.com/sitemap.xml" not in robots_text:
            errors.append("robots.txt must reference the canonical sitemap URL")

    sitemap = ROOT / "sitemap.xml"
    if not sitemap.exists():
        errors.append("sitemap.xml is missing")
    else:
        try:
            root = ET.parse(sitemap).getroot()
            locs = [el.text.strip() for el in root.iter() if el.tag.endswith("loc") and el.text]
            if root.tag.split("}")[-1] != "urlset":
                errors.append("sitemap.xml root element must be urlset")
            if not locs:
                errors.append("sitemap.xml contains no URL entries")
            if len(locs) != len(set(locs)):
                errors.append("sitemap.xml contains duplicate URLs")
            for loc in locs:
                u = urlparse(loc)
                if u.scheme != "https" or u.netloc.lower() not in SITE_HOSTS:
                    errors.append(f"sitemap URL must use the canonical HTTPS host: {loc}")
                    continue
                if u.query or u.fragment:
                    errors.append(f"sitemap URL must not contain query parameters or fragments: {loc}")
                if u.path in directory_routes and not u.path.endswith("/") and u.path not in CORE_NO_SLASH_ROUTES:
                    errors.append(f"sitemap URL points to a redirecting directory route; use trailing slash: {loc}")
                target = url_to_file(u.path)
                if not target.is_file():
                    errors.append(f"sitemap URL has no matching file: {loc}")
                elif target.name == "404.html":
                    errors.append(f"sitemap must not include 404 page: {loc}")
                page = pages.get(target)
                if page and any("noindex" in directive.lower() for directive in page.robots):
                    errors.append(f"sitemap must not include a noindex URL (remove it or make the destination indexable): {loc}")
                if page and page.canonicals and page.canonicals[0] != loc:
                    errors.append(f"sitemap/canonical mismatch: {loc} vs {page.canonicals[0]}")
            sitemap_set = set(locs)
            expected_sitemap = {
                page.canonicals[0] for path, page in pages.items()
                if path.name != "404.html"
                and path.relative_to(ROOT).as_posix() not in LEGACY_REDIRECTS
                and not (path.suffix == ".html" and (ROOT / path.relative_to(ROOT).with_suffix("") / "index.html").is_file())
                and len(page.canonicals) == 1
                and not any("noindex" in directive.lower() for directive in page.robots)
            }
            missing_from_sitemap = sorted(expected_sitemap - sitemap_set)
            unexpected_in_sitemap = sorted(sitemap_set - expected_sitemap)
            for missing_url in missing_from_sitemap:
                errors.append(f"indexable canonical page is missing from sitemap.xml: {missing_url}")
            for unexpected_url in unexpected_in_sitemap:
                errors.append(f"sitemap URL is not an indexable canonical page: {unexpected_url}")
            print(f"Indexable canonical URLs: {len(expected_sitemap)}; sitemap URLs: {len(locs)}; missing: {len(missing_from_sitemap)}; unexpected/non-indexable: {len(unexpected_in_sitemap)}.")
            print(f"Audited {len(html_files)} HTML files and {len(locs)} sitemap URLs.")
        except Exception as e:
            errors.append(f"Could not parse sitemap.xml: {e}")
    # Generator templates must emit the same clean state and wireless routes as public pages.
    legacy_generator_href = re.compile(
        r"""href\s*=\s*(['"])/(?:internet-providers-(?:ohio|new-jersey|oregon|florida|georgia|illinois))(?:\.html)?\1|href\s*=\s*(['"])/wireless\2""",
        re.IGNORECASE,
    )
    generator_scripts = sorted(
        list((ROOT / "scripts").glob("generate-*.py"))
        + list((ROOT / "scripts").glob("sync-*.py"))
    )
    for generator in generator_scripts:
        generator_text = generator.read_text(encoding="utf-8", errors="replace")
        if legacy_generator_href.search(generator_text):
            errors.append(
                f"{generator.relative_to(ROOT)}: generator template contains a legacy state or wireless href"
            )

    for item in warnings:
        print("WARNING:", item)
    for item in errors:
        print("ERROR:", item)
    print(f"Summary: {len(errors)} errors, {len(warnings)} warnings.")
    return 1 if errors else 0

if __name__ == "__main__":
    sys.exit(main())
