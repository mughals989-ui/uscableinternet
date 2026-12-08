#!/usr/bin/env python3
"""Add provider-specific descriptions to provider listings throughout the static site.

This runs before the SEO audit and Jekyll build, so clean routes, state/city pages,
comparison pages and provider detail pages all receive the same reviewed copy.
"""
from html import unescape
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
DESCRIPTIONS = {
    "spectrum": ("Spectrum", ["Spectrum", "Spectrum Internet", "Spectrum TV"],
        "Spectrum primarily delivers residential broadband over a hybrid fiber-coaxial cable network. Download and upload performance, available tiers, equipment and promotional terms vary by service address; check the address-specific offer and broadband facts label."),
    "xfinity": ("Xfinity", ["Xfinity", "Xfinity Internet", "Xfinity TV"],
        "Xfinity residential internet is primarily delivered over Comcast's hybrid fiber-coaxial cable network, with service tiers and network capabilities varying by market. Confirm the connection type, upload speed, equipment charges, data policies and full post-promotion price for the exact address."),
    "att_fiber": ("AT&T Fiber", ["AT&T Fiber", "AT&T Internet Fiber"],
        "AT&T Fiber is a fiber-to-the-home broadband service where AT&T has extended its fiber network. It is distinct from AT&T Internet Air and legacy copper-based services, so confirm that the address qualifies specifically for Fiber and check the upload and download speeds on the current broadband facts label."),
    "att_air": ("AT&T Internet Air", ["AT&T Internet Air", "Internet Air"],
        "AT&T Internet Air is a fixed-wireless home internet service that uses AT&T's mobile network and an indoor gateway rather than a dedicated fiber or cable line to the home. Eligibility and real-world speeds depend on the service address, radio signal and local network capacity."),
    "verizon_fios": ("Verizon Fios", ["Verizon Fios", "Fios"],
        "Verizon Fios is a wired fiber-to-the-premises service in parts of the Northeast and Mid-Atlantic. It is separate from Verizon 5G Home Internet; check the exact address to confirm Fios eligibility, available speed tiers and whether the offer is fiber."),
    "verizon_5g": ("Verizon 5G Home", ["Verizon 5G Home", "Verizon 5G", "5G Home from Verizon"],
        "Verizon 5G Home uses Verizon's fixed-wireless network and a home gateway instead of a dedicated fiber or cable connection. Availability, speed and performance depend on the address, local 5G coverage, signal conditions and network capacity; it is not the same product as Fios."),
    "tmobile_home": ("T-Mobile 5G Home Internet", ["T-Mobile 5G Home", "T-Mobile Home Internet", "T-Mobile 5G Internet"],
        "T-Mobile Home Internet is fixed-wireless broadband delivered through a cellular home gateway over T-Mobile's network. Service is capacity- and address-dependent, and actual speeds can change with signal quality, indoor placement, congestion and network conditions."),
    "tmobile_fiber": ("T-Mobile Fiber", ["T-Mobile Fiber"],
        "T-Mobile Fiber is a wired fiber broadband offering available only in selected markets and neighborhoods. It is a different connection from T-Mobile's 5G Home Internet; verify that the address qualifies for the fiber product and review the actual upload and download tiers."),
    "frontier": ("Frontier Fiber", ["Frontier Fiber", "Frontier Communications"],
        "Frontier Fiber is a fiber-to-the-home service in parts of Frontier's footprint. Frontier also has legacy copper-based service in some locations, so an address being in Frontier territory does not by itself establish fiber availability; confirm the technology and speed tier before ordering."),
    "google_fiber": ("Google Fiber", ["Google Fiber"],
        "Google Fiber operates a fiber-to-the-home network in selected metropolitan areas. Its symmetrical multi-gig options and plan lineup are market-specific; enter the complete address to confirm whether the home is serviceable and which tiers are offered."),
    "quantum": ("Quantum Fiber", ["Quantum Fiber"],
        "Quantum Fiber is a fiber-to-the-home broadband brand operating in selected parts of the former CenturyLink/Lumen footprint. Availability is built out neighborhood by neighborhood; do not assume every CenturyLink address has fiber, and verify the exact technology and plan at the address."),
    "kinetic": ("Kinetic by Windstream", ["Kinetic by Windstream", "Kinetic Fiber", "Kinetic"],
        "Kinetic by Windstream serves a mix of communities with fiber and legacy copper-based broadband. The Kinetic Fiber label should be used only where fiber-to-the-home is specifically available; check the service address and confirm the connection type, upload speed and current plan."),
    "brightspeed": ("Brightspeed", ["Brightspeed Fiber", "Brightspeed"],
        "Brightspeed operates a mix of fiber and legacy copper broadband networks across its regional footprint. Fiber availability is limited to areas where its fiber build has reached the property; verify that the offer is Brightspeed Fiber rather than DSL before comparing speeds."),
    "earthlink": ("EarthLink", ["EarthLink Fiber", "EarthLink Internet", "EarthLink"],
        "EarthLink sells broadband plans using underlying network partners rather than one nationwide access network. The actual connection may be fiber, cable, fixed wireless or another technology depending on the address, so confirm the underlying network, speed, installation and provider responsible for service."),
    "optimum": ("Optimum", ["Optimum Fiber", "Optimum Internet", "Optimum"],
        "Optimum operates both cable and fiber networks in different parts of its footprint. Its brand name alone does not identify the connection type at a home; confirm whether the address receives fiber-to-the-home or cable service and compare the corresponding upload speeds and terms."),
    "metronet": ("Metronet", ["Metronet"],
        "Metronet is a fiber broadband operator that builds and operates fiber-to-the-home networks in selected cities and communities. Coverage is local rather than nationwide, and available speeds, installation details and pricing depend on whether the network has reached the specific property."),
    "astound": ("Astound Broadband", ["Astound Broadband Fiber", "Astound Broadband", "Astound"],
        "Astound Broadband operates regional cable and fiber networks, including markets previously served under regional cable brands. The technology and available upload speeds differ by market and address; verify whether the offer is fiber-to-the-home or coaxial cable."),
    "cox": ("Cox", ["Cox Fiber", "Cox Internet", "Cox Communications", "Cox"],
        "Cox primarily provides residential broadband over its cable network, with fiber-to-the-home available in selected areas. Confirm the actual technology at the property instead of assuming a Cox listing means fiber, and review upload speeds, data policies and equipment terms."),
    "ziply": ("Ziply Fiber", ["Ziply Fiber", "Ziply"],
        "Ziply Fiber serves parts of Washington, Oregon, Idaho and Montana with fiber broadband, while some locations may still have legacy DSL service. Confirm that the specific address is fiber-qualified and review the symmetrical speed tiers available there."),
    "fidium": ("Fidium Fiber", ["Fidium Fiber", "Fidium"],
        "Fidium is a fiber broadband brand serving selected communities through its regional network. Fiber availability and plan choices depend on local construction and the exact property; confirm the address and current upload and download tiers directly with Fidium."),
    "tds": ("TDS", ["TDS Fiber", "TDS Telecom", "TDS"],
        "TDS Telecom provides broadband through a mix of fiber, cable and legacy network technologies in regional markets. Confirm which access technology reaches the address, because TDS service in one community does not establish fiber availability in another."),
    "wow": ("WOW!", ["WOW! Internet", "WOW!"],
        "WOW! provides broadband in selected regional markets, primarily using cable infrastructure, with network technology and product options varying by location. Check the exact address for availability, upload speeds, equipment charges and current offer conditions."),
    "breezeline": ("Breezeline", ["Breezeline"],
        "Breezeline is a regional broadband provider whose residential internet service is primarily delivered over cable networks in its operating areas. Coverage and speed tiers vary by community; check the exact address and compare upload speeds, equipment and promotional terms."),
    "mediacom": ("Mediacom Xtream", ["Mediacom Xtream", "Mediacom"],
        "Mediacom Xtream residential internet is primarily delivered over a hybrid fiber-coaxial cable network in Mediacom's regional footprint. Available tiers and upload speeds vary by address; review data policies, equipment charges and the regular rate after any promotion."),
    "sparklight": ("Sparklight", ["Sparklight", "Cable One"],
        "Sparklight is a regional cable broadband provider serving communities in multiple states. Its cable network and available speed tiers are market-specific; confirm service at the exact address and compare upload speeds, data policies and equipment costs."),
    "gci": ("GCI", ["GCI", "General Communication Inc"],
        "GCI is an Alaska-focused telecommunications provider with broadband delivered over different network technologies depending on the community. Urban and remote locations can have different infrastructure and plan terms; confirm the exact access technology and address-specific performance."),
    "hawaiian": ("Hawaiian Telcom", ["Hawaiian Telcom Fiber", "Hawaiian Telcom"],
        "Hawaiian Telcom provides broadband across Hawaii using fiber and legacy network infrastructure. Fiber availability varies by island, neighborhood and property; verify the exact service technology and available upload and download tiers at the address."),
    "epb": ("EPB Fiber Optics", ["EPB Fiber Optics", "EPB"],
        "EPB Fiber Optics is a community-owned fiber network serving Chattanooga and nearby parts of Tennessee. Its service area is geographically limited; confirm that the property lies within EPB's network before comparing its fiber plans."),
    "greenlight": ("Greenlight Networks", ["Greenlight Networks", "Greenlight Fiber"],
        "Greenlight Networks is a regional fiber-to-the-home provider serving selected communities in New York. Its footprint is neighborhood-specific, so check the complete address to confirm service and the current symmetrical speed options."),
    "gonetspeed": ("GoNetspeed", ["GoNetspeed"],
        "GoNetspeed builds fiber-to-the-home networks in selected communities across the Northeast and Mid-Atlantic. Availability depends on local construction and whether the fiber network reaches the property; verify the exact address and available tiers."),
    "empire": ("Empire Access", ["Empire Access", "Empire Fiber"],
        "Empire Access is a regional provider offering fiber broadband in selected communities, particularly in parts of the Northeast. Its service footprint is local and buildout-dependent; confirm that the specific address is passed by its fiber network."),
    "sonic": ("Sonic", ["Sonic Fiber", "Sonic Internet", "Sonic"],
        "Sonic offers fiber broadband in selected markets and may use other access technologies in parts of its footprint. Confirm whether the property qualifies for Sonic Fiber, rather than assuming all Sonic service has the same connection type or speed."),
    "allo": ("ALLO Fiber", ["ALLO Fiber", "ALLO"],
        "ALLO provides fiber-to-the-home broadband in selected communities, often through locally built networks. Its footprint is limited to participating towns and neighborhoods; check the exact address for service and current symmetrical speed tiers."),
    "cspire": ("C Spire", ["C Spire Fiber", "C Spire"],
        "C Spire offers fiber broadband in selected parts of its regional footprint and other telecommunications services elsewhere. Confirm that the address qualifies for C Spire Fiber and check the current upload and download tiers rather than assuming statewide coverage."),
    "glo": ("Glo Fiber", ["Glo Fiber"],
        "Glo Fiber is a regional fiber-to-the-home service available in selected communities. Coverage depends on local network construction and property eligibility; check the complete address and confirm the exact plan and installation terms."),
    "bluepeak": ("Bluepeak", ["Bluepeak"],
        "Bluepeak provides broadband in selected regional markets using a mix of fiber and other network infrastructure. The connection type and speed tiers depend on the location; verify that the specific address qualifies for fiber if fiber service is what you are comparing."),
    "altafiber": ("altafiber", ["altafiber", "Cincinnati Bell"]),
        "altafiber provides fiber and other broadband services in parts of Ohio, Kentucky and Indiana. Its fiber footprint is not universal across its operating region; confirm the exact address and distinguish fiber service from any legacy or other access product."),
    "lumos": ("Lumos", ["Lumos Fiber", "Lumos"]),
        "Lumos builds fiber-to-the-home networks in selected communities. Its footprint is expanding market by market, so check whether the network has reached the specific property and confirm the available symmetrical speed tiers."),
    "ripple": ("Ripple Fiber", ["Ripple Fiber"]),
        "Ripple Fiber is a regional fiber network builder and broadband provider expanding in selected communities. Availability is tied to completed local construction; a citywide presence does not guarantee that an individual street or building is serviceable."),
    "wyyerd": ("Wyyerd Fiber", ["Wyyerd Fiber", "Wyyerd"]),
        "Wyyerd Fiber operates fiber-to-the-home networks in selected communities in the western United States. Coverage is neighborhood-specific; confirm that the exact property is connected to its network and review the current symmetrical speed tiers."),
    "surf": ("Surf Internet", ["Surf Internet"]),
        "Surf Internet provides broadband in selected Midwestern communities using fiber and other local network technologies. The connection type and speeds vary by service area; confirm that the address is eligible for fiber before comparing plans."),
    "point": ("Point Broadband", ["Point Broadband"]),
        "Point Broadband operates regional fiber and other broadband networks in selected communities. Availability depends on the local buildout and property; verify the technology, upload speed and installation conditions at the exact address."),
    "gateway": ("Gateway Fiber", ["Gateway Fiber"]),
        "Gateway Fiber builds fiber-to-the-home networks in selected communities. Its service area is limited to neighborhoods where construction is complete; check the full address for serviceability and current plan tiers."),
    "liveoak": ("LiveOak Fiber", ["LiveOak Fiber", "LiveOak"]),
        "LiveOak Fiber is a regional fiber-to-the-home provider serving selected communities in the southeastern United States. Its footprint depends on local construction, so confirm that the property is passed by its network."),
    "iq": ("IQ Fiber", ["IQ Fiber"]),
        "IQ Fiber operates fiber-to-the-home service in selected markets. Availability is tied to the provider's local network footprint; enter the full address to verify service and current symmetrical plan options."),
    "clearwave": ("Clearwave Fiber", ["Clearwave Fiber", "Clearwave"]),
        "Clearwave Fiber provides fiber broadband in selected communities and regional markets. Coverage is built out locally, so confirm the exact property and available speed tiers rather than relying on a city or ZIP-code match."),
    "tachus": ("Tachus Fiber", ["Tachus Fiber", "Tachus"]),
        "Tachus Fiber is a regional fiber-to-the-home provider serving selected communities, particularly in Texas. Its network does not cover every address in a city; check the full property address and current plan availability."),
    "omni": ("Omni Fiber", ["Omni Fiber"]),
        "Omni Fiber builds fiber-to-the-home networks in selected communities. Serviceability depends on completed neighborhood construction; confirm the exact address and current upload and download tiers."),
    "ting": ("Ting Internet", ["Ting Internet", "Ting Fiber", "Ting"]),
        "Ting Internet offers fiber broadband in selected communities, with service availability tied to its local fiber footprint. Confirm that the property is within the network and review current symmetrical speed options and installation terms."),
    "vexus": ("Vexus Fiber", ["Vexus Fiber", "Vexus"]),
        "Vexus Fiber provides fiber-to-the-home broadband in selected regional markets. Its coverage is community- and neighborhood-specific; verify the exact address and available service tiers before ordering."),
    "dobson": ("Dobson Fiber", ["Dobson Fiber", "Dobson"]),
        "Dobson Fiber is a regional fiber broadband provider serving selected communities. Check whether its fiber network reaches the specific address and confirm the plan's upload speed, installation details and current price."),
    "ezee": ("Ezee Fiber", ["Ezee Fiber"]),
        "Ezee Fiber builds fiber-to-the-home networks in selected communities. Availability depends on local construction and property eligibility; verify the complete address and current symmetrical speed tiers."),
    "hotwire": ("Hotwire Communications", ["Hotwire Communications", "Hotwire Fiber"]),
        "Hotwire Communications provides fiber-based broadband and managed connectivity in selected residential communities and multi-dwelling properties. Availability may depend on a building-level agreement, so confirm service with the property and provider."),
    "midco": ("Midco", ["Midco"]),
        "Midco provides broadband in regional markets using cable and fiber infrastructure. Technology and upload speeds vary by community and address; confirm whether the property receives cable or fiber service and compare the full plan terms."),
    "armstrong": ("Armstrong", ["Armstrong", "Armstrong Zoom"]),
        "Armstrong provides regional cable and broadband services in selected communities. Available technologies, speeds and bundles vary by market; check the address-specific internet offer and total monthly cost."),
    "buckeye": ("Buckeye Broadband", ["Buckeye Broadband", "Buckeye"]),
        "Buckeye Broadband is a regional provider serving parts of Ohio and Michigan, with residential internet delivered over its local network infrastructure. Confirm the address, connection type, upload speed and current offer."),
    "hughesnet": ("Hughesnet", ["HughesNet", "Hughesnet"]),
        "Hughesnet delivers home internet using geostationary satellite technology, making it an option where wired and terrestrial wireless networks are limited. Satellite latency, data allowances, equipment and plan terms differ from fiber or cable; check the address-specific offer."),
    "viasat": ("Viasat", ["Viasat"]),
        "Viasat provides satellite broadband for homes in areas with limited wired coverage. Performance, data policies, equipment and plan availability vary by location and package; compare the complete contract and monthly cost with other available technologies."),
    "starlink": ("Starlink", ["Starlink"]),
        "Starlink delivers broadband through a constellation of low-Earth-orbit satellites and a customer dish. It can reach many rural and remote locations, but service requires suitable sky visibility and performance can vary with congestion, weather and local capacity; residential and roaming plans are different."),
    "directv": ("DIRECTV", ["DIRECTV", "DIRECTV STREAM"]),
        "DIRECTV offers satellite television and a separate internet-delivered streaming service. Equipment, channel packages, introductory rates, regular pricing and contract terms differ between the two products; confirm which service is being offered and review all fees."),
    "dish": ("DISH", ["DISH Network", "DISH"]),
        "DISH provides satellite television packages delivered through a satellite dish and receiver equipment. Channel lineups, equipment, contract requirements, promotional periods and fees vary by package and address; verify the complete offer before ordering."),
    "youtube_tv": ("YouTube TV", ["YouTube TV"]),
        "YouTube TV is a live television streaming service delivered over an existing broadband connection, not a cable or satellite access network. Channel availability, local stations, add-ons, simultaneous streams and subscription pricing can vary."),
    "sling": ("Sling TV", ["Sling TV", "Sling"]),
        "Sling TV is an internet-based live television service with different channel packages and optional add-ons. It requires a separate broadband connection, and local-channel availability, device support and the total price depend on the selected package and location."),
}

# Match provider labels from headings, image alt text, and table cells, preferring the most specific alias.
ALIASES = []
for key, (label, aliases, description) in DESCRIPTIONS.items():
    for alias in aliases:
        ALIASES.append((alias, key))
ALIASES.sort(key=lambda item: len(item[0]), reverse=True)

def plain(value: str) -> str:
    value = unescape(re.sub(r"<[^>]+>", " ", value))
    return re.sub(r"\s+", " ", value).strip().lower()

def match_provider(value: str):
    text = plain(value)
    for alias, key in ALIASES:
        a = plain(alias)
        if a and (text == a or text.startswith(a + " ") or (" " + a + " ") in (" " + text + " ")):
            return key
    return None

def paragraph(key: str) -> str:
    return f'<p class="provider-description">{DESCRIPTIONS[key][2]}</p>'

def enrich_article(match):
    block = match.group(0)
    if 'class="provider-description"' in block:
        return block
    key = None
    heading = re.search(r"<h[23]\b[^>]*>([\s\S]*?)</h[23]>", block, re.I)
    if heading:
        key = match_provider(heading.group(1))
    if not key:
        for alt in re.findall(r"\balt=[\"']([^\"']+)[\"']", block, re.I):
            key = match_provider(alt)
            if key:
                break
    if not key:
        return block
    if heading:
        pos = heading.end()
    else:
        tag = re.search(r"<span\b(?=[^>]*\bclass=[\"'][^\"']*\btag\b)[^>]*>[\s\S]*?</span>", block, re.I)
        if not tag:
            return block
        pos = tag.end()
    return block[:pos] + paragraph(key) + block[pos:]

def enrich_heading(match, html: str):
    heading = match.group(0)
    key = match_provider(match.group(1))
    if not key:
        return heading
    tail = html[match.end():match.end()+500]
    if 'class="provider-description"' in tail:
        return heading
    return heading + paragraph(key)

def enrich_table_row(match):
    row = match.group(0)
    if 'class="provider-description"' in row:
        return row
    cells = list(re.finditer(r"<td\b[^>]*>([\s\S]*?)</td>", row, re.I))
    if len(cells) < 2:
        return row
    key = match_provider(cells[0].group(1))
    if not key:
        return row
    last = cells[-1]
    insert = paragraph(key)
    return row[:last.end()-5] + insert + row[last.end()-5:]

def process(html: str) -> str:
    # Provider cards on comparison and state pages.
    html = re.sub(r"<article\b[^>]*>[\s\S]*?</article>", enrich_article, html, flags=re.I)
    # Provider detail sections in city/state and dedicated guide pages.
    heading_pattern = re.compile(r"<h[23]\b[^>]*>([\s\S]*?)</h[23]>", re.I)
    html = heading_pattern.sub(lambda m: enrich_heading(m, html), html)
    # Provider comparison tables: add a precise provider note to the notes cell.
    html = re.sub(r"<tr\b[^>]*>[\s\S]*?</tr>", enrich_table_row, html, flags=re.I)
    return html

def main():
    files = sorted(ROOT.rglob("*.html"))
    changed = 0
    injected = 0
    for path in files:
        if any(part in {".git", "_site"} for part in path.parts):
            continue
        original = path.read_text(encoding="utf-8")
        updated = process(original)
        if updated != original:
            path.write_text(updated, encoding="utf-8")
            changed += 1
            injected += updated.count('class="provider-description"') - original.count('class="provider-description"')
    print(f"Added {injected} provider-specific descriptions across {changed} of {len(files)} HTML pages.")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
