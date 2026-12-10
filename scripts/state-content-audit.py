#!/usr/bin/env python3
"""Report repeated copy across the 50 root state pages without inventing local facts."""
from collections import Counter, defaultdict
from html.parser import HTMLParser
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
STATES = set("""alabama alaska arizona arkansas california colorado connecticut delaware florida georgia hawaii idaho illinois indiana iowa kansas kentucky louisiana maine maryland massachusetts michigan minnesota mississippi missouri montana nebraska nevada new-hampshire new-jersey new-mexico new-york north-carolina north-dakota ohio oklahoma oregon pennsylvania rhode-island south-carolina south-dakota tennessee texas utah vermont virginia washington west-virginia wisconsin wyoming""".split())

class MainText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.in_main = False
        self.depth = 0
        self.in_text = False
        self.current = []
        self.blocks = []
        self.headings = []
    def handle_starttag(self, tag, attrs):
        if tag == "main":
            self.in_main = True
            self.depth += 1
        elif self.in_main and tag in ("p", "h2", "h3"):
            self.in_text = True
            self.current = []
            self.current_tag = tag
    def handle_endtag(self, tag):
        if self.in_main and tag in ("p", "h2", "h3") and self.in_text:
            text = re.sub(r"\s+", " ", " ".join(self.current)).strip()
            if text:
                if self.current_tag == "p":
                    self.blocks.append(text)
                else:
                    self.headings.append(text)
            self.in_text = False
        elif tag == "main" and self.in_main:
            self.depth -= 1
            if self.depth <= 0:
                self.in_main = False
    def handle_data(self, data):
        if self.in_main and self.in_text:
            self.current.append(data)

def main():
    pages = []
    for slug in sorted(STATES):
        path = ROOT / f"internet-providers-{slug}.html"
        if path.is_file():
            parser = MainText()
            parser.feed(path.read_text(encoding="utf-8", errors="replace"))
            pages.append((slug, parser))
    counts = Counter()
    owners = defaultdict(list)
    for slug, parser in pages:
        unique = set(parser.blocks)
        for paragraph in unique:
            if len(paragraph) < 90 or re.search(r"disclosure|affiliate|compensation|last reviewed|confirm with the provider", paragraph, re.I):
                continue
            counts[paragraph] += 1
            owners[paragraph].append(slug)
    repeated = [(n, p) for p, n in counts.items() if n >= 3]
    repeated.sort(reverse=True)
    print(f"State content audit: {len(pages)} of 50 expected root state pages found.")
    print(f"Repeated non-disclosure paragraphs appearing in 3+ state pages: {len(repeated)}")
    for n, paragraph in repeated[:12]:
        excerpt = paragraph if len(paragraph) <= 260 else paragraph[:257] + "..."
        print(f"- {n} pages ({', '.join(owners[paragraph][:8])}): {excerpt}")
    print("Recommended verified local sections (leave as TODO until primary sources are checked):")
    for section in (
        "State broadband office, BEAD/CPF status, and current application or grant programs.",
        "Major local and regional fiber, cable, fixed-wireless, and municipal providers with official footprint links.",
        "Rural, tribal, mountain, coastal, or remote-community connectivity constraints supported by state/local sources.",
        "Disaster, wildfire, hurricane, flood, winter-storm, or power-resilience notes only where state agencies document relevance.",
    ):
        print(f"- TODO: {section}")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
