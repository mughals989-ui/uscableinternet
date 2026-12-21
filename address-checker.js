/* Address lookup and autocomplete engine. Loaded only on the address checker. */
var FS = "";
var PHONE = "888-630-3881";
var PHONE_LINK = "tel:8886303881";

// Official provider destinations used to link FCC-reported provider names.
 // This directory intentionally stores no prices, promotions, or coverage claims.
var D = [
  ["i","Spectrum Internet","https://www.spectrum.com/internet"],
  ["i","Verizon Fios & 5G","https://www.verizon.com/home/internet/"],
  ["i","AT&T Internet & Fiber","https://www.att.com/Internet/fiber/"],
  ["i","T-Mobile 5G Home","https://www.t-mobile.com/home-internet/plans"],
  ["i","Xfinity","https://www.xfinity.com/learn/internet-service"],
  ["i","HughesNet","https://www.hughesnet.com/home-satellite-internet-plans"],
  ["i","Starlink","https://starlink.com/us/service-plans"],
  ["i","Cox Internet","https://www.cox.com/residential/mdu-community/quick-connect.html"],
  ["i","Optimum","https://www.optimum.com/rate-card"],
  ["i","Frontier Fiber","https://go.frontier.com/fiber/internet"],
  ["i","Google Fiber","https://fiber.google.com/"],
  ["i","Viasat","https://www.viasat.com/isg/availability/"]
];

function trackUciEvent(name, params) {
  if (typeof window.gtag === "function") {
    try { window.gtag("event", name, params || {}); } catch (e) {}
  }
  if (["address_check_start", "address_check_submit", "address_check_results", "address_check_error"].indexOf(name) !== -1) {
    try {
      if (typeof window.uciQueueCrmEvent === "function") window.uciQueueCrmEvent(name);
      else if (typeof window.uciCrmEvent === "function") window.uciCrmEvent(name);
    } catch (e) {}
  }
}

var $ = function(id) { return document.getElementById(id); };

function esc(s) {
  return String(s).replace(/[&<>"']/g, function(c) {
    return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];
  });
}

var STN = {
  AL:"Alabama",AK:"Alaska",AZ:"Arizona",AR:"Arkansas",CA:"California",
  CO:"Colorado",CT:"Connecticut",DE:"Delaware",DC:"District of Columbia",
  FL:"Florida",GA:"Georgia",HI:"Hawaii",ID:"Idaho",IL:"Illinois",
  IN:"Indiana",IA:"Iowa",KS:"Kansas",KY:"Kentucky",LA:"Louisiana",
  ME:"Maine",MD:"Maryland",MA:"Massachusetts",MI:"Michigan",
  MN:"Minnesota",MS:"Mississippi",MO:"Missouri",MT:"Montana",
  NE:"Nebraska",NV:"Nevada",NH:"New Hampshire",NJ:"New Jersey",
  NM:"New Mexico",NY:"New York",NC:"North Carolina",ND:"North Dakota",
  OH:"Ohio",OK:"Oklahoma",OR:"Oregon",PA:"Pennsylvania",RI:"Rhode Island",
  SC:"South Carolina",SD:"South Dakota",TN:"Tennessee",TX:"Texas",
  UT:"Utah",VT:"Vermont",VA:"Virginia",WA:"Washington",
  WV:"West Virginia",WI:"Wisconsin",WY:"Wyoming"
};

function stCode(name) {
  var value = String(name || "").trim().toLowerCase();
  for (var k in STN) { if (STN[k].toLowerCase() === value) return k; }
  return "";
}

function normalizeState(value) {
  var code = String(value || "").trim().toUpperCase();
  return STN[code] ? code : stCode(value);
}

function geo(params) {
  var url = "https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=1&countrycodes=us";
  for (var k in params) { if (params[k]) url += "&" + k + "=" + encodeURIComponent(params[k]); }
  var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  var timeout = controller ? setTimeout(function() { controller.abort(); }, 8000) : null;
  var options = {headers:{"Accept-Language":"en"}};
  if (controller) options.signal = controller.signal;
  return fetch(url, options)
    .then(function(r) {
      if (!r.ok) throw new Error("Address search service returned HTTP " + r.status);
      return r.json();
    })
    .then(function(data) {
      return {location:data && data[0] ? data[0] : null, error:false};
    })
    .catch(function(error) {
      return {location:null, error:true, message:error && error.message ? error.message : "Network or timeout error"};
    })
    .then(function(outcome) {
      if (timeout) clearTimeout(timeout);
      return outcome;
    });
}

(function() {
  var form = $("af");
  if (!form) return;
  var addressInput = $("a-query"), addressStarted = false;
  if (addressInput) addressInput.addEventListener("input", function() {
    var current = addressInput.value.trim();
    if (addressStarted || !current) return;
    addressStarted = true;
    trackUciEvent("address_check_start", {lookup_type:/^\\d{5}(?:-\\d{4})?$/.test(current) ? "zip_code" : "full_address"});
  });
  form.onsubmit = function(e) {
    e.preventDefault();
    var err = $("ae");
    var input = $("a-query");
    var value = input ? input.value.trim() : "";
    var zipPattern = /^\d{5}(-\d{4})?$/;
    if (err) err.textContent = "";
    if (zipPattern.test(value)) {
      trackUciEvent("address_check_submit", {lookup_type:"zip_code"});
      lookupArea({zip:value}, "ZIP code " + value);
      return;
    }
    if (value.length < 8) {
      if (err) err.textContent = "Enter a full U.S. street address or a valid 5-digit ZIP code.";
      return;
    }
    trackUciEvent("address_check_submit", {lookup_type:"full_address"});
    lookupArea({query:value}, value);
  };
})();


function setupAddressAutocomplete() {
  var streetInput = $("a-query");
  if (!streetInput || streetInput.dataset.autocompleteReady === "1") return;
  streetInput.dataset.autocompleteReady = "1";
  // The single-field form places the input inside .fr, not inside its label.
  var label = streetInput.closest(".fr") || streetInput.parentElement;
  if (!label) return;
  label.classList.add("address-autocomplete");
  var menu = document.createElement("div");
  menu.className = "address-suggestions";
  menu.id = "address-suggestions";
  menu.setAttribute("role", "listbox");
  menu.hidden = true;
  label.appendChild(menu);
  var timer = null;
  var requestNumber = 0;
  var activeIndex = -1;
  var current = [];

  function closeMenu() {
    menu.hidden = true;
    menu.innerHTML = "";
    current = [];
    activeIndex = -1;
    streetInput.setAttribute("aria-expanded", "false");
  }
  function stateAbbr(value) {
    var upper = String(value || "").toUpperCase().trim();
    if (STN[upper]) return upper;
    return stCode(value || "");
  }
  function displayAddress(p, typedAddress) {
    var street = p.street || p.name || "";
    // Photon often returns a street-level result without a house number.
    // Preserve the house number the visitor already typed in that case.
    var typedMatch = String(typedAddress || "").trim().match(/^(\d+[A-Za-z]?(?:-\d+[A-Za-z]?)?)\s+/);
    var number = p.housenumber || (street && typedMatch ? typedMatch[1] : "");
    var line = [number, street].filter(Boolean).join(" ");
    var city = p.city || p.town || p.village || p.locality || p.district || "";
    var state = stateAbbr(p.state);
    var zip = p.postcode || "";
    return {
      line: line || p.name || "",
      city: city,
      state: state,
      zip: zip,
      label: [line || p.name, city, state, zip].filter(Boolean).join(", ")
    };
  }
  function choose(item) {
    // Selecting a suggestion is an explicit address choice, so start the
    // availability lookup immediately instead of requiring a second click.
    streetInput.value = item.label || item.line || "";
    closeMenu();
    streetInput.dispatchEvent(new Event("change", {bubbles:true}));
    var form = $("af");
    // Call the same submit handler used by the manual button. This avoids
    // relying on synthetic/native form submission behavior after a menu click.
    if (form && typeof form.onsubmit === "function") {
      form.onsubmit(new Event("submit", {cancelable:true, bubbles:true}));
    }
  }
  function render(features, typedAddress) {
    current = features.map(function(feature) {
      return displayAddress(feature.properties || {}, typedAddress);
    }).filter(function(item) { return item.line && item.label; });
    if (!current.length) { closeMenu(); return; }
    menu.innerHTML = current.map(function(item, i) {
      return '<button type="button" role="option" aria-selected="false" class="address-suggestion" data-index="' + i + '">' +
        '<span class="suggestion-main">' + esc(item.label) + '</span><span class="suggestion-hint">Use this address</span></button>';
    }).join("") + '<div class="address-attribution">Address data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · Search by Photon</div>';
    menu.hidden = false;
    streetInput.setAttribute("aria-expanded", "true");
    menu.querySelectorAll("button[data-index]").forEach(function(button) {
      button.addEventListener("mousedown", function(event) { event.preventDefault(); });
      button.addEventListener("click", function() {
        var item = current[Number(button.dataset.index)];
        if (item) choose(item);
      });
    });
  }
  streetInput.setAttribute("role", "combobox");
  streetInput.setAttribute("aria-autocomplete", "list");
  streetInput.setAttribute("aria-controls", menu.id);
  streetInput.setAttribute("aria-expanded", "false");
  streetInput.addEventListener("input", function() {
    if (timer) clearTimeout(timer);
    // Editing a new address invalidates any older lookup and hides stale results.
    lookupSequence++;
    var previousResults = $("res");
    if (previousResults) previousResults.hidden = true;
    // Never let keyboard selection use suggestions for the previous query.
    current = [];
    activeIndex = -1;
    var value = streetInput.value.trim();
    var query = value + ", United States";
    var thisRequest = ++requestNumber;
    if (value.length < 3) { closeMenu(); return; }
    menu.hidden = false;
    menu.innerHTML = '<div class="address-suggestion-status">Searching U.S. addresses…</div>';
    streetInput.setAttribute("aria-expanded", "true");
    timer = setTimeout(function() {
      fetch("https://photon.komoot.io/api/?q=" + encodeURIComponent(query) + "&limit=12&lang=en", {
        headers: {"Accept":"application/json"}
      }).then(function(response) {
        if (!response.ok) throw new Error("Address search unavailable");
        return response.json();
      }).then(function(data) {
        if (thisRequest !== requestNumber) return;
        var features = (data.features || []).filter(function(feature) {
          var p = feature.properties || {};
          return String(p.countrycode || "").toLowerCase() === "us";
        }).slice(0, 6);
        render(features, value);
      }).catch(function() {
        if (thisRequest !== requestNumber) return;
        closeMenu();
      });
    }, 350);
  });
  streetInput.addEventListener("keydown", function(event) {
    if (menu.hidden || !current.length) {
      if (event.key === "Escape") closeMenu();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      activeIndex = event.key === "ArrowDown" ? (activeIndex + 1) % current.length : (activeIndex - 1 + current.length) % current.length;
      menu.querySelectorAll(".address-suggestion").forEach(function(button, i) {
        button.classList.toggle("active", i === activeIndex);
        button.setAttribute("aria-selected", i === activeIndex ? "true" : "false");
      });
    } else if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      choose(current[activeIndex]);
    } else if (event.key === "Escape") {
      closeMenu();
    }
  });
  document.addEventListener("click", function(event) {
    if (!label.contains(event.target)) closeMenu();
  });
}

// The address checker now uses one combined address/ZIP input.
setupAddressAutocomplete();

var AVAILABILITY_API = "https://uscableinternet-availability.mughals989.workers.dev/";
// Each new submission invalidates every older geocoding or coverage response.
var lookupSequence = 0;

function loadAvailabilityRenderer() {
  if (typeof window.renderAvailability === "function") return Promise.resolve();
  if (window.__uciAvailabilityRendererPromise) return window.__uciAvailabilityRendererPromise;
  window.__uciAvailabilityRendererPromise = new Promise(function(resolve, reject) {
    var script = document.createElement("script");
    script.src = "/availability-renderer.js?v=2";
    script.async = true;
    script.onload = resolve;
    script.onerror = function() {
      window.__uciAvailabilityRendererPromise = null;
      reject(new Error("Could not load provider results renderer"));
    };
    document.head.appendChild(script);
  });
  return window.__uciAvailabilityRendererPromise;
}

function lookupArea(info, label) {
  var requestId = ++lookupSequence;
  var result = $("res");
  if (!result) return;
  result.hidden = false;
  result.innerHTML = '<p class="nt">Finding the location and checking reported internet coverage…</p>';
  var query = info.query
    ? {q:info.query + ", United States"}
    : {postalcode:info.zip, country:"United States"};

  function usable(location) {
    return location && isFinite(parseFloat(location.lat)) && isFinite(parseFloat(location.lon));
  }
  function showLookupError() {
    result.innerHTML = '<div class="area"><h2>Address lookup is temporarily unavailable.</h2><p class="nt">The address service did not respond reliably. Please wait a moment and try again. You can also use ZIP-code search.</p></div>';
  }
  function showNoMatch() {
    result.innerHTML = '<div class="area"><h2>We couldn’t match that exact U.S. address.</h2><p class="nt">Check the house number, street, city, state and ZIP code. If the address is correct, try the ZIP-code search instead. ZIP results represent reported coverage near the ZIP location, not a confirmed result for an individual home.</p></div>';
  }

  geo(query).then(function(outcome) {
    if (requestId !== lookupSequence) return;
    if (usable(outcome.location)) {
      showArea(info, outcome.location, label, requestId);
      return;
    }
    if (outcome.error) {
      showLookupError();
      return;
    }
    if (!info.street) {
      showNoMatch();
      return;
    }

    // Retry a no-match street address as a single free-form query.
    // Keep at least one second between public Nominatim requests.
    result.innerHTML = '<p class="nt">Trying an alternate address match…</p>';
    var fullAddress = [info.street, info.unit, info.city, info.state, info.zip, "United States"].filter(Boolean).join(", ");
    setTimeout(function() {
      if (requestId !== lookupSequence) return;
      geo({q:fullAddress}).then(function(fallback) {
        if (requestId !== lookupSequence) return;
        if (usable(fallback.location)) {
          showArea(info, fallback.location, label, requestId);
        } else if (fallback.error) {
          showLookupError();
        } else {
          showNoMatch();
        }
      });
    }, 1100);
  });
}

function normalizeProviderName(value) {
  return String(value || "").toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

// Match FCC legal/business names through explicit aliases, never arbitrary
// substrings that can send an unrelated provider to another company's site.
var PROVIDER_LINKS = [
  {aliases:["spectrum","charter communications","charter communications inc"],url:"https://www.spectrum.com/internet"},
  {aliases:["verizon","verizon fios","verizon communications"],url:"https://www.verizon.com/home/internet/"},
  {aliases:["at and t mobility","att mobility","at t mobility","att mobility llc"],url:"https://www.att.com/internet/internet-air/"},
  {aliases:["at and t","att","at t","att internet"],url:"https://www.att.com/internet/"},
  {aliases:["t mobile","t mobile usa"],url:"https://www.t-mobile.com/home-internet/plans"},
  {aliases:["xfinity","comcast","comcast cable communications"],url:"https://www.xfinity.com/learn/internet-service"},
  {aliases:["hughesnet","hughes network systems"],url:"https://www.hughesnet.com/home-satellite-internet-plans"},
  {aliases:["starlink","spacex starlink"],url:"https://starlink.com/us/service-plans"},
  {aliases:["cox","cox communications"],url:"https://www.cox.com/residential/internet.html"},
  {aliases:["optimum","altice usa","cablevision"],url:"https://www.optimum.com/internet"},
  {aliases:["frontier","frontier communications"],url:"https://go.frontier.com/fiber/internet"},
  {aliases:["google fiber","google fiber inc"],url:"https://fiber.google.com/"},
  {aliases:["viasat","viasat inc"],url:"https://www.viasat.com/isg/availability/"},
  {aliases:["skywire","skywire networks"],url:"https://skywirenetworks.com/residential-internet"},
  {aliases:["starry","starry internet"],url:"https://starry.com/"},
  {aliases:["astound","astound broadband","rcn","wave broadband","grande communications"],url:"https://www.astound.com/"},
  {aliases:["windstream","windstream communications","kinetic"],url:"https://www.windstream.com/"},
  {aliases:["brightspeed","brightspeed llc"],url:"https://www.brightspeed.com/"}
];

function providerDirectoryMatch(name) {
  var normalized = normalizeProviderName(name);
  if (!normalized) return null;
  for (var i = 0; i < PROVIDER_LINKS.length; i++) {
    var aliases = PROVIDER_LINKS[i].aliases;
    for (var j = 0; j < aliases.length; j++) {
      var alias = normalizeProviderName(aliases[j]);
      if (normalized === alias || normalized.indexOf(alias + " ") === 0) {
        return {url:PROVIDER_LINKS[i].url};
      }
    }
  }
  return null;
}

function showArea(info, location, label, requestId) {
  var address = location && location.address || {};
  var stateCode = (address["ISO3166-2-lvl4"] || "").replace("US-", "");
  var area = {
    street:info.query ? [address.house_number, address.road].filter(Boolean).join(" ") : "",
    city:address.city || address.town || address.village || address.hamlet || "",
    county:address.county || "",
    state:normalizeState(stateCode) || normalizeState(address.state),
    zip:info.zip || address.postcode || "",
    lat:parseFloat(location.lat),
    lon:parseFloat(location.lon)
  };
  var stateName = STN[area.state] || "";
  var place = [area.city, area.state].filter(Boolean).join(", ") || "ZIP " + area.zip;
  var result = $("res");
  var endpoint = AVAILABILITY_API + "?lat=" + encodeURIComponent(area.lat) + "&lng=" + encodeURIComponent(area.lon);

  if (!isFinite(area.lat) || !isFinite(area.lon)) {
    result.innerHTML = '<div class="area"><h2>We could not locate this address precisely.</h2><p class="nt">Please try the full street address or ZIP code again.</p></div>';
    return;
  }

  fetch(endpoint, {headers:{"Accept":"application/json"}, cache:"no-store"})
    .then(function(response) {
      return response.text().then(function(body) {
        var data = {};
        try { data = JSON.parse(body); } catch(e) {}
        if (requestId !== lookupSequence) return null;
        if (!response.ok) {
          var error = new Error(data.error || data.message || "Coverage service returned HTTP " + response.status);
          error.status = response.status;
          error.data = data;
          throw error;
        }
        return data;
      });
    })
    .then(function(data) {
      if (requestId !== lookupSequence || !data) return;
      var providers = Array.isArray(data.providers) ? data.providers : [];
      if (!providers.length) {
        result.innerHTML = '<div class="area"><h2>No provider listings were returned for this mapped location.</h2><p class="nt">This does not prove that internet service is unavailable. Check the address directly with providers or use the FCC National Broadband Map.</p><p><a href="https://broadbandmap.fcc.gov/home" target="_blank" rel="noopener">Open the FCC National Broadband Map</a></p></div>';
        trackUciEvent("address_check_results", {lookup_type:info.query ? "full_address" : "zip_code",state:area.state || "unknown",provider_count:0,source:"broadbandmap_api"});
        return;
      }
      var list = providers.map(function(p) {
        var name = String(p.name || p.brand_name || "").trim();
        var technology = String(p.technology || p.tech || "Internet");
        var match = providerDirectoryMatch(name);
        var downValue = p.max_download_mbps != null ? p.max_download_mbps : p.download_mbps;
        var upValue = p.max_upload_mbps != null ? p.max_upload_mbps : p.upload_mbps;
        // Missing/null values are unknown, not zero-Mbps service claims.
        var down = downValue == null || downValue === "" ? NaN : Number(downValue);
        var up = upValue == null || upValue === "" ? NaN : Number(upValue);
        var speed = Number.isFinite(down) ? down + " Mbps down" + (Number.isFinite(up) ? " / " + up + " Mbps up" : "") : "Speed not reported";
        return {
          name:name || "Provider",
          tech:technology,
          speed:speed,
          download:Number.isFinite(down) ? down : -1,
          // Use the explicit directory first, then the existing verified official-site map.
          url:match ? match.url : "",
          category:"Internet service provider"
        };
      }).filter(function(p){ return p.name !== "Provider"; });

      trackUciEvent("address_check_results", {lookup_type:info.query ? "full_address" : "zip_code",state:area.state || "unknown",provider_count:list.length,source:"broadbandmap_api"});
      loadAvailabilityRenderer().then(function() {
        if (requestId !== lookupSequence) return;
        window.renderAvailability(
          area, place, stateName, list,
          "Provider listings are based on the Broadband Map coverage cell containing this search location. This is area-level reported coverage, not confirmation that a provider can connect the exact home.",
          false
        );
      }).catch(function() {
        result.innerHTML = '<div class="area"><h2>Provider results could not be displayed.</h2><p class="nt">Please try the lookup again. No provider availability is being inferred.</p></div>';
      });
    })
    .catch(function(error) {
      if (requestId !== lookupSequence) return;
      var status = error && error.status;
      var message = status === 429
        ? "The coverage data provider has reached its request limit. No provider results are being shown as available. Please try again later or check the FCC map directly."
        : "We could not retrieve location-specific provider data right now. No generic provider list is being substituted.";
      result.innerHTML = '<div class="area"><h2>Address-specific provider data is temporarily unavailable.</h2><p class="nt">' + esc(message) + '</p><p><a href="https://broadbandmap.fcc.gov/home" target="_blank" rel="noopener">Check this location on the FCC National Broadband Map</a></p></div>';
      trackUciEvent("address_check_error", {lookup_type:info.query ? "full_address" : "zip_code",state:area.state || "unknown",status:status || 0});
    });
}


window.uciAddressCheckerReady = true;
window.dispatchEvent(new Event("uci:address-checker-ready"));
