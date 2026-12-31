#!/usr/bin/env python3
"""Add provider-specific descriptions to provider listings across every HTML route."""
from html import unescape
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]

# Each entry: internal key, aliases seen in headings/cards, concise provider-specific description.
DATA = [
("spectrum", ["Spectrum", "Spectrum Internet"], "Spectrum primarily delivers residential broadband over a hybrid fiber-coaxial cable network. Download and upload performance, available tiers, equipment and promotional terms vary by service address; check the address-specific offer and broadband facts label."),
("xfinity", ["Xfinity", "Xfinity Internet"], "Xfinity residential internet is primarily delivered over Comcast's hybrid fiber-coaxial cable network, with service tiers and network capabilities varying by market. Confirm the connection type, upload speed, equipment charges, data policies and full post-promotion price for the exact address."),
("att_fiber", ["AT&T Fiber", "AT&amp;T Fiber", "AT&T Internet Fiber"], "AT&T Fiber is a fiber-to-the-home broadband service where AT&T has extended its fiber network. It is distinct from AT&T Internet Air and legacy copper-based services, so confirm that the address qualifies specifically for Fiber and check the upload and download speeds on the current broadband facts label."),
("att_air", ["AT&T Internet Air", "Internet Air"], "AT&T Internet Air is fixed-wireless home internet delivered through AT&T's mobile network and a home gateway rather than a dedicated fiber or cable line. Eligibility and real-world speeds depend on the address, radio signal and local network capacity."),
("verizon_fios", ["Verizon Fios", "Fios"], "Verizon Fios is a wired fiber-to-the-premises service in parts of the Northeast and Mid-Atlantic. It is separate from Verizon 5G Home Internet; check the exact address to confirm Fios eligibility and the available speed tiers."),
("verizon_5g", ["Verizon 5G Home", "Verizon 5G", "5G Home from Verizon"], "Verizon 5G Home uses Verizon's fixed-wireless network and a home gateway instead of a dedicated fiber or cable connection. Availability and performance depend on address, 5G coverage, signal conditions and network capacity; it is not the same product as Fios."),
("tmobile_home", ["T-Mobile 5G Home", "T-Mobile Home Internet", "T-Mobile 5G Internet"], "T-Mobile Home Internet is fixed-wireless broadband delivered through a cellular home gateway over T-Mobile's network. Service is capacity- and address-dependent, and actual speeds can change with signal quality, gateway placement, congestion and network conditions."),
("tmobile_fiber", ["T-Mobile Fiber"], "T-Mobile Fiber is a wired fiber broadband offering available only in selected markets and neighborhoods. It is a different connection from T-Mobile 5G Home Internet; verify that the address qualifies for fiber and review the actual upload and download tiers."),
("frontier", ["Frontier Fiber", "Frontier Communications"], "Frontier Fiber is a fiber-to-the-home service in parts of Frontier's footprint. Verizon has owned Frontier since January 2026, and the Frontier name is still in use. Frontier also has legacy copper-based service in some locations, so an address being in Frontier territory does not by itself establish fiber availability; confirm the technology and speed tier before ordering."),
("google_fiber", ["Google Fiber"], "GFiber, formerly Google Fiber, operates a fiber-to-the-home network in selected metropolitan areas. Its symmetrical multi-gig options and plan lineup are market-specific; enter the complete address to confirm whether the home is serviceable and which tiers are offered."),
("quantum", ["Quantum Fiber"], "Quantum Fiber is a fiber-to-the-home broadband brand in selected parts of the former CenturyLink/Lumen footprint. AT&amp;T bought the consumer fiber business from Lumen in February 2026. Availability is built out neighborhood by neighborhood; do not assume every CenturyLink address has fiber, and verify the exact technology and plan at the address."),
("kinetic", ["Kinetic by Windstream", "Kinetic Fiber", "Kinetic"], "Kinetic by Windstream serves a mix of communities with fiber and legacy copper-based broadband. The Kinetic Fiber label should be used only where fiber-to-the-home is specifically available; check the service address and confirm connection type, upload speed and current plan."),
("brightspeed", ["Brightspeed Fiber", "Brightspeed"], "Brightspeed operates a mix of fiber and legacy copper broadband networks across its regional footprint. Fiber availability is limited to areas where its fiber build has reached the property; verify that the offer is Brightspeed Fiber rather than DSL before comparing speeds."),
("earthlink", ["EarthLink Fiber", "EarthLink Internet", "EarthLink"], "EarthLink sells broadband plans using underlying network partners rather than one nationwide access network. The actual connection may be fiber, cable, fixed wireless or another technology depending on the address, so confirm the underlying network, speed, installation and provider responsible for service."),
("optimum", ["Optimum Fiber", "Optimum Internet", "Optimum"], "Optimum operates both cable and fiber networks in different parts of its footprint. Its brand name alone does not identify the connection type at a home; confirm whether the address receives fiber-to-the-home or cable service and compare the corresponding upload speeds and terms."),
("metronet", ["Metronet"], "Metronet is a fiber broadband operator that builds and operates fiber-to-the-home networks in selected cities and communities. Coverage is local rather than nationwide, and available speeds, installation details and pricing depend on whether the network has reached the specific property."),
("astound", ["Astound Broadband Fiber", "Astound Broadband", "Astound"], "Astound Broadband operates regional cable and fiber networks, including markets previously served under regional cable brands. The technology and available upload speeds differ by market and address; verify whether the offer is fiber-to-the-home or coaxial cable."),
("cox", ["Cox Fiber (now Spectrum)", "Cox Fiber", "Cox Internet", "Cox Communications", "Cox"], "Cox became Spectrum in September 2026. The former Cox network is mostly cable, with fiber-to-the-home in selected areas. New customers order Spectrum plans, while existing Cox customers can keep their current plan for now. Confirm the connection type and upload speed at your address."),
("ziply", ["Ziply Fiber", "Ziply"], "Ziply Fiber serves parts of Washington, Oregon, Idaho and Montana with fiber broadband, while some locations may still have legacy DSL service. Confirm that the specific address is fiber-qualified and review the symmetrical speed tiers available there."),
("fidium", ["Fidium Fiber", "Fidium"], "Fidium is a fiber broadband brand serving selected communities through its regional network. Fiber availability and plan choices depend on local construction and the exact property; confirm the address and current upload and download tiers directly with Fidium."),
("tds", ["TDS Fiber", "TDS Telecom", "TDS"], "TDS Telecom provides broadband through a mix of fiber, cable and legacy network technologies in regional markets. Confirm which access technology reaches the address, because TDS service in one community does not establish fiber availability in another."),
("wow", ["WOW! Internet", "WOW!"], "WOW! provides broadband in selected regional markets, primarily using cable infrastructure, with network technology and product options varying by location. Check the exact address for availability, upload speeds, equipment charges and current offer conditions."),
("breezeline", ["Breezeline"], "Breezeline is a regional broadband provider whose residential internet service is primarily delivered over cable networks in its operating areas. Coverage and speed tiers vary by community; check the exact address and compare upload speeds, equipment and promotional terms."),
("mediacom", ["Mediacom Xtream", "Mediacom"], "Mediacom Xtream residential internet is primarily delivered over a hybrid fiber-coaxial cable network in Mediacom's regional footprint. Available tiers and upload speeds vary by address; review data policies, equipment charges and the regular rate after any promotion."),
("sparklight", ["Sparklight", "Cable One"], "Sparklight is a regional cable broadband provider serving communities in multiple states. Its cable network and available speed tiers are market-specific; confirm service at the exact address and compare upload speeds, data policies and equipment costs."),
("gci", ["GCI", "General Communication Inc"], "GCI is an Alaska-focused telecommunications provider with broadband delivered over different network technologies depending on the community. Urban and remote locations can have different infrastructure and plan terms; confirm the exact access technology and address-specific performance."),
("hawaiian", ["Hawaiian Telcom Fiber", "Hawaiian Telcom"], "Hawaiian Telcom provides broadband across Hawaii using fiber and legacy network infrastructure. Fiber availability varies by island, neighborhood and property; verify the exact service technology and available upload and download tiers at the address."),
("epb", ["EPB Fiber Optics", "EPB"], "EPB Fiber Optics is a community-owned fiber network serving Chattanooga and nearby parts of Tennessee. Its service area is geographically limited; confirm that the property lies within EPB's network before comparing fiber plans."),
("greenlight", ["Greenlight Networks", "Greenlight Fiber"], "Greenlight Networks is a regional fiber-to-the-home provider serving selected communities in New York. Its footprint is neighborhood-specific, so check the complete address to confirm service and current symmetrical speed options."),
("gonetspeed", ["GoNetspeed"], "GoNetspeed builds fiber-to-the-home networks in selected communities across the Northeast and Mid-Atlantic. Availability depends on local construction and whether the fiber network reaches the property; verify the exact address and available tiers."),
("empire", ["Empire Access", "Empire Fiber"], "Empire Access is a regional provider offering fiber broadband in selected communities, particularly in parts of the Northeast. Its service footprint is local and buildout-dependent; confirm that the specific address is passed by its fiber network."),
("sonic", ["Sonic Fiber", "Sonic Internet", "Sonic"], "Sonic offers fiber broadband in selected markets and may use other access technologies in parts of its footprint. Confirm whether the property qualifies for Sonic Fiber, rather than assuming all Sonic service has the same connection type or speed."),
("allo", ["ALLO Fiber", "ALLO"], "ALLO provides fiber-to-the-home broadband in selected communities, often through locally built networks. Its footprint is limited to participating towns and neighborhoods; check the exact address for service and current symmetrical speed tiers."),
("cspire_5g", ["C Spire 5G Home Internet", "C Spire 5G"], "C Spire 5G Home Internet is a fixed-wireless broadband service offered in selected areas of Mississippi. It uses a cellular home gateway; availability and performance depend on the address, signal and local network capacity. Confirm current service and terms directly with C Spire."),
("cspire", ["C Spire Fiber", "C Spire"], "C Spire offers fiber broadband in selected parts of its regional footprint and other telecommunications services elsewhere. Confirm that the address qualifies for C Spire Fiber and check the current upload and download tiers rather than assuming statewide coverage."),
("geolinks", ["GeoLinks"], "GeoLinks provides fixed-wireless broadband in selected communities. Its network technology, coverage, speeds and pricing depend on the service address; check GeoLinks’ residential availability tool for the current options."),
("glo", ["Glo Fiber"], "Glo Fiber is a regional fiber-to-the-home service available in selected communities. Coverage depends on local network construction and property eligibility; check the complete address and confirm the exact plan and installation terms."),
("bluepeak", ["Bluepeak"], "Bluepeak provides broadband in selected regional markets using a mix of fiber and other network infrastructure. The connection type and speed tiers depend on the location; verify that the specific address qualifies for fiber if fiber service is what you are comparing."),
("altafiber", ["altafiber", "Cincinnati Bell"], "altafiber provides fiber and other broadband services in parts of Ohio, Kentucky and Indiana. Its fiber footprint is not universal across its operating region; confirm the exact address and distinguish fiber service from any legacy or other access product."),
("lumos", ["Lumos Fiber", "Lumos"], "Lumos builds fiber-to-the-home networks in selected communities. Its footprint is expanding market by market, so check whether the network has reached the specific property and confirm the available symmetrical speed tiers."),
("ripple", ["Ripple Fiber"], "Ripple Fiber is a regional fiber network builder and broadband provider expanding in selected communities. Availability is tied to completed local construction; a citywide presence does not guarantee that an individual street or building is serviceable."),
("wyyerd", ["Wyyerd Fiber", "Wyyerd"], "Wyyerd Fiber operates fiber-to-the-home networks in selected communities in the western United States. Coverage is neighborhood-specific; confirm that the exact property is connected to its network and review current symmetrical speed tiers."),
("surf", ["Surf Internet"], "Surf Internet provides broadband in selected Midwestern communities using fiber and other local network technologies. The connection type and speeds vary by service area; confirm that the address is eligible for fiber before comparing plans."),
("point", ["Point Broadband"], "Point Broadband operates regional fiber and other broadband networks in selected communities. Availability depends on the local buildout and property; verify the technology, upload speed and installation conditions at the exact address."),
("gateway", ["Gateway Fiber"], "Gateway Fiber builds fiber-to-the-home networks in selected communities. Its service area is limited to neighborhoods where construction is complete; check the full address for serviceability and current plan tiers."),
("liveoak", ["LiveOak Fiber", "LiveOak"], "LiveOak Fiber is a regional fiber-to-the-home provider serving selected communities in the southeastern United States. Its footprint depends on local construction, so confirm that the property is passed by its network."),
("iq", ["IQ Fiber"], "IQ Fiber operates fiber-to-the-home service in selected markets. Availability is tied to the provider's local network footprint; enter the full address to verify service and current symmetrical plan options."),
("clearwave", ["Clearwave Fiber", "Clearwave"], "Clearwave Fiber provides fiber broadband in selected communities and regional markets. Coverage is built out locally, so confirm the exact property and available speed tiers rather than relying on a city or ZIP-code match."),
("tachus", ["Tachus Fiber", "Tachus"], "Tachus Fiber is a regional fiber-to-the-home provider serving selected communities, particularly in Texas. Its network does not cover every address in a city; check the full property address and current plan availability."),
("omni", ["Omni Fiber"], "Omni Fiber builds fiber-to-the-home networks in selected communities. Serviceability depends on completed neighborhood construction; confirm the exact address and current upload and download tiers."),
("ting", ["Ting Internet", "Ting Fiber", "Ting"], "Ting Internet offers fiber broadband in selected communities, with service availability tied to its local fiber footprint. Confirm that the property is within the network and review current symmetrical speed options and installation terms."),
("vexus", ["Vexus Fiber", "Vexus"], "Vexus Fiber provides fiber-to-the-home broadband in selected regional markets. Its coverage is community- and neighborhood-specific; verify the exact address and available service tiers before ordering."),
("dobson", ["Dobson Fiber", "Dobson"], "Dobson Fiber is a regional fiber broadband provider serving selected communities. Check whether its fiber network reaches the specific address and confirm the plan's upload speed, installation details and current price."),
("ezee", ["Ezee Fiber"], "Ezee Fiber builds fiber-to-the-home networks in selected communities. Availability depends on local construction and property eligibility; verify the complete address and current symmetrical speed tiers."),
("hotwire", ["Hotwire Communications", "Hotwire Fiber"], "Hotwire Communications provides fiber-based broadband and managed connectivity in selected residential communities and multi-dwelling properties. Availability may depend on a building-level agreement, so confirm service with the property and provider."),
("midco", ["Midco"], "Midco provides broadband in regional markets using cable and fiber infrastructure. Technology and upload speeds vary by community and address; confirm whether the property receives cable or fiber service and compare the full plan terms."),
("armstrong", ["Armstrong", "Armstrong Zoom"], "Armstrong provides regional cable and broadband services in selected communities. Available technologies, speeds and bundles vary by market; check the address-specific internet offer and total monthly cost."),
("buckeye", ["Buckeye Broadband", "Buckeye"], "Buckeye Broadband is a regional provider serving parts of Ohio and Michigan, with residential internet delivered over its local network infrastructure. Confirm the address, connection type, upload speed and current offer."),
("hughesnet", ["HughesNet", "Hughesnet"], "Hughesnet delivers home internet using geostationary satellite technology, making it an option where wired and terrestrial wireless networks are limited. Satellite latency, data allowances, equipment and plan terms differ from fiber or cable; check the address-specific offer."),
("viasat", ["Viasat"], "Viasat provides satellite broadband for homes in areas with limited wired coverage. Performance, data policies, equipment and plan availability vary by location and package; compare the complete contract and monthly cost with other available technologies."),
("starlink", ["Starlink"], "Starlink delivers broadband through low-Earth-orbit satellites and a customer dish. It can reach many rural and remote locations, but service requires suitable sky visibility and performance can vary with congestion, weather and local capacity; residential and roaming plans are different."),
("spectrum_tv", ["Spectrum TV"], "Spectrum TV offers cable television packages and streaming options in eligible markets. Channel lineups, local stations, equipment, promotional pricing and regular rates vary by address; confirm the current package and full monthly cost with Spectrum."),
("xfinity_tv", ["Xfinity TV"], "Xfinity TV offers cable television packages and X1 and streaming options in eligible markets. Package availability, channel lineups, equipment, broadcast and regional sports fees, and promotional terms vary by market; review the full bill before ordering."),
("cox_tv", ["Cox Contour TV (now Spectrum)", "Cox Contour TV"], "Cox became Spectrum in September 2026. New customers in former Cox areas choose from Spectrum TV plans, while existing Contour TV customers can keep their current plan for now. Confirm channels, equipment and fees for your address."),
("verizon_fios_tv", ["Verizon Fios TV"], "Verizon Fios TV is available in selected Fios markets and may be offered with Fios internet. Check the address for TV package eligibility, channel lineups, set-top equipment, regional fees and bundle requirements."),
("optimum_tv", ["Optimum TV"], "Optimum TV package availability and delivery options vary by market. Confirm the local channel lineup, equipment, any required Optimum internet service, fees and regular monthly price."),
("mediacom_tv", ["Mediacom Xtream TV"], "Mediacom Xtream TV offers television packages in selected Mediacom markets. Check local channel lineups, equipment, fees, bundle or internet requirements and the post-promotion monthly cost."),
("astound_tv", ["Astound TV"], "Astound TV availability and package options vary across Astound’s regional markets. Confirm the local channel lineup, equipment, required services, fees and complete monthly price for the service address."),
("breezeline_tv", ["Breezeline TV"], "Breezeline TV is available in selected Breezeline markets. Review the local package lineup, equipment, internet or bundle requirements, regional fees and promotional terms before ordering."),
("wow_tv", ["WOW! TV"], "WOW! TV availability and delivery options depend on the local WOW! service area. Check current television packages, channel lineups, equipment, internet requirements and the total monthly charges."),
("tds_tv", ["TDS TV"], "TDS TV availability and package choices vary by community. Confirm the local channel lineup, equipment, service requirements, fees and current package terms directly with TDS."),
("directv", ["DIRECTV STREAM", "DIRECTV"], "DIRECTV offers satellite television and a separate internet-delivered streaming service. Equipment, channel packages, introductory rates, regular pricing and contract terms differ between the two products; confirm which service is being offered and review all fees."),
("dish", ["DISH Network", "DISH"], "DISH provides satellite television packages delivered through a satellite dish and receiver equipment. Channel lineups, equipment, contract requirements, promotional periods and fees vary by package and address; verify the complete offer before ordering."),
("youtube_tv", ["YouTube TV"], "YouTube TV is a live television streaming service delivered over an existing broadband connection, not a cable or satellite access network. Channel availability, local stations, add-ons, simultaneous streams and subscription pricing can vary."),
("sling", ["Sling TV", "Sling"], "Sling TV is an internet-based live television service with different channel packages and optional add-ons. It requires a separate broadband connection, and local-channel availability, device support and the total price depend on the selected package and location."),
]

def normalize(value):
    value = unescape(re.sub(r"<[^>]+>", " ", value)).lower()
    return re.sub(r"[^a-z0-9]+", " ", value).strip()

ALIASES = sorted(
    [(normalize(alias), key) for key, aliases, _ in DATA for alias in aliases],
    key=lambda item: len(item[0]),
    reverse=True,
)
DESC = {key: description for key, _, description in DATA}

def find_key(value):
    value = normalize(value)
    for alias, key in ALIASES:
        if value == alias or value.startswith(alias + " ") or (" " + alias + " ") in (" " + value + " "):
            return key
    return None

def paragraph(key):
    return f'<p class="provider-description">{DESC[key]}</p>'

def enrich_article(match):
    block = match.group(0)
    key = None
    heading = re.search(r"<h[23]\b[^>]*>([\s\S]*?)</h[23]>", block, re.I)
    if heading:
        # FAQ questions are editorial answers, not provider cards.
        heading_text = unescape(re.sub(r"<[^>]+>", " ", heading.group(1))).strip()
        if "?" in heading_text:
            return block
        key = find_key(heading.group(1))
    if not key:
        for alt in re.findall(r'\balt=["\']([^"\']+)["\']', block, re.I):
            key = find_key(alt)
            if key:
                break
    # Never infer a provider from arbitrary paragraph copy: a card can mention
    # competitors, causing the wrong provider description to be injected.
    if not key:
        for label in re.findall(r"<a\b[^>]*>([\s\S]*?)</a>", block, re.I):
            key = find_key(label)
            if key:
                break
    if not key or key == "directv":
        return block
    replacement = paragraph(key)
    existing = re.search(r'<p\b[^>]*class=["\'][^"\']*\bprovider-description\b[^"\']*["\'][^>]*>[\s\S]*?</p>', block, re.I)
    if existing:
        # Refresh stale generated copy as well as adding missing descriptions.
        return block[:existing.start()] + replacement + block[existing.end():]
    if heading:
        pos = heading.end()
    else:
        tag = re.search(r'<span\b(?=[^>]*\bclass=["\'][^"\']*\btag\b)[^>]*>[\s\S]*?</span>', block, re.I)
        if not tag:
            return block
        pos = tag.end()
    return block[:pos] + replacement + block[pos:]

def enrich_heading(match, html):
    heading = match.group(0)
    heading_text = unescape(re.sub(r"<[^>]+>", " ", match.group(1))).strip()
    if "?" in heading_text:
        return heading
    key = find_key(match.group(1))
    if not key or key == "directv":
        return heading
    # Do not inject long provider copy into linked cards or other interactive text.
    prefix = html[:match.start()]
    for tag in ("a", "button"):
        opens = list(re.finditer(rf"<{tag}\b", prefix, re.I))
        closes = list(re.finditer(rf"</{tag}\s*>", prefix, re.I))
        last_open = opens[-1].start() if opens else -1
        last_close = closes[-1].start() if closes else -1
        if last_open > last_close:
            return heading
    tail = html[match.end():match.end()+600]
    if 'class="provider-description"' in tail:
        return heading
    return heading + paragraph(key)

def enrich_row(match):
    # Comparison-table cells already contain concise, column-specific guidance.
    # Do not append long provider descriptions to the final cell: this creates
    # clutter and duplicates content elsewhere on state and city pages.
    return match.group(0)
def process(html):
    html = re.sub(r"<article\b[^>]*>[\s\S]*?</article>", enrich_article, html, flags=re.I)
    heading_pattern = re.compile(r"<h[23]\b[^>]*>([\s\S]*?)</h[23]>", re.I)
    html = heading_pattern.sub(lambda match: enrich_heading(match, html), html)
    html = re.sub(r"<tr\b[^>]*>[\s\S]*?</tr>", enrich_row, html, flags=re.I)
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
