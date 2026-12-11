/* Provider logo injection and comparison filters. Loaded only where needed. */
var LOGOS = {
  spectrum:"/spectrum.png",xfinity:"/xfinity.png",att:"/att.png",verizon:"/verizon.png",
  quantumfiber:"https://images.squarespace-cdn.com/content/v1/68bdfc48361780252f901075/7dd5f2c3-d18f-42b0-930c-b9492b3148b8/QuantumFiber_logo_stacked_FullColor_SM_RGB.jpg",
  centurylink:"https://assets.ctl.io/images/centurylink-logo.svg",
  tmobile:"/tmobile.png",cox:"/Cox.png",optimum:"/Optimum.png",frontier:"/Frontier.png",
  googlefiber:"/Google%20Fiber.png",hughesnet:"/hughesnet.png",starlink:"/Starlink.png",viasat:"/Viasat.png",
  astound:"/assets/astound-broadband-logo.png",skywire:"/assets/skywire-networks-logo.png",
  minternet:"/assets/minternet-logo.png",starry:"/assets/starry-internet-logo.png",
  windstream:"/assets/windstream-logo.png",brightspeed:"/Brightspeed.png",
  smartway:"/assets/smart-way-communications.png",metronet:"/assets/metronet.png",
  gonetspeed:"/assets/gonetspeed.png",wow:"/assets/wow.png",
  ziply:"/assets/ziply-fiber.png",consolidated:"/assets/consolidated-communications.png",
  sparklight:"/assets/sparklight.png"
};
function logoKey(name) {
  var value = String(name).toLowerCase();
  var keys = [
    ["smart way","smartway"],["smartway","smartway"],["quantum fiber","quantumfiber"],["quantumfiber","quantumfiber"],["centurylink","centurylink"],["century link","centurylink"],["brightspeed","brightspeed"],
    ["metronet","metronet"],["gonetspeed","gonetspeed"],["go netspeed","gonetspeed"],
    ["wow","wow"],["wideopenwest","wow"],["ziply","ziply"],
    ["consolidated","consolidated"],["consolidaed","consolidated"],["sparklight","sparklight"],
    ["google fiber","googlefiber"],["t-mobile","tmobile"],["at&t","att"],
    ["astound","astound"],["skywire","skywire"],["minternet","minternet"],
    ["starry","starry"],["windstream","windstream"],["spectrum","spectrum"],
    ["xfinity","xfinity"],["verizon","verizon"],["cox","cox"],["optimum","optimum"],
    ["frontier","frontier"],["hughesnet","hughesnet"],["starlink","starlink"],["viasat","viasat"]
  ];
  for (var i = 0; i < keys.length; i++) { if (value.indexOf(keys[i][0]) !== -1) return keys[i][1]; }
  return "";
}
(function() {
  document.querySelectorAll(".names span").forEach(function(span) {
    var key = logoKey(span.textContent);
    if (!key || !LOGOS[key]) return;
    var image = new Image();
    image.className = "slogo";
    image.alt = span.textContent;
    image.onload = function() { span.textContent = ""; span.appendChild(image); span.classList.add("haslogo"); };
    image.src = LOGOS[key];
  });
})();

(function() {
  document.querySelectorAll(".chips[data-target]").forEach(function(group) {
    var grid = document.getElementById(group.getAttribute("data-target"));
    if (!grid) return;
    group.addEventListener("click", function(e) {
      var button = e.target.closest("button[data-f]");
      if (!button) return;
      var filter = String(button.getAttribute("data-f") || "all").toLowerCase();
      group.querySelectorAll("button[data-f]").forEach(function(item) { item.classList.toggle("on", item === button); });
      grid.querySelectorAll(".card[data-t]").forEach(function(card) {
        var type = String(card.getAttribute("data-t") || "").toLowerCase();
        var price = parseFloat(card.getAttribute("data-p"));
        var show = filter === "all" ||
          (filter === "fiber" && type.indexOf("fiber") !== -1) ||
          (filter === "cable" && type === "cable") ||
          (filter === "5g" && type.indexOf("5g") !== -1) ||
          (filter === "satellite" && type.indexOf("satellite") !== -1) ||
          (filter === "u35" && isFinite(price) && price < 35) ||
          (filter === "cabletv" && type === "cabletv") ||
          (filter === "stream" && type === "stream");
        card.style.display = show ? "" : "none";
      });
    });
  });
})();


// Provider logos on state and city comparison pages.
(function addStateProviderLogos() {
  var logoFiles = {
    spectrum:"/spectrum.png", xfinity:"/xfinity.png", att:"/att.png",
    verizon:"/verizon.png", tmobile:"/tmobile.png", cox:"/Cox.png",
    optimum:"/Optimum.png", frontier:"/Frontier.png",
    googlefiber:"/Google%20Fiber.png", hughesnet:"/hughesnet.png",
    starlink:"/Starlink.png", viasat:"/Viasat.png",
    astound:"/assets/astound-broadband-logo.png",
    starry:"/assets/starry-internet-logo.png",
    windstream:"/assets/windstream-logo.png",
    kinetic:"/kinetic-windstream.png", brightspeed:"/Brightspeed.png",
    smartway:"/assets/smart-way-communications.png",
    metronet:"/assets/metronet.png", gonetspeed:"/assets/gonetspeed.png",
    wow:"/assets/wow.png", ziply:"/assets/ziply-fiber.png",
    consolidated:"/assets/consolidated-communications.png",
    sparklight:"/assets/sparklight.png",
    directv:"/Directv.png", dish:"/Dish.png"
  };
  function keyFor(text) {
    var s = String(text || "").toLowerCase().replace(/&amp;/g, "&");
    var pairs = [
      ["smart way","smartway"],["smartway","smartway"],
      ["metronet","metronet"],["gonetspeed","gonetspeed"],["go netspeed","gonetspeed"],
      ["wideopenwest","wow"],["wow","wow"],["ziply","ziply"],
      ["consolidated","consolidated"],["consolidaed","consolidated"],
      ["sparklight","sparklight"],["google fiber","googlefiber"],
      ["t-mobile","tmobile"],["at&t","att"],
      ["hughesnet","hughesnet"],["brightspeed","brightspeed"],
      ["kinetic","kinetic"],["windstream","windstream"],
      ["directv","directv"],["dish","dish"],["astound","astound"],
      ["starry","starry"],["spectrum","spectrum"],["xfinity","xfinity"],
      ["verizon","verizon"],["cox","cox"],["optimum","optimum"],
      ["frontier","frontier"],["starlink","starlink"],["viasat","viasat"]
    ];
    for (var i=0;i<pairs.length;i++) if (s.indexOf(pairs[i][0]) !== -1) return pairs[i][1];
    return "";
  }
  function insertLogo(target, label) {
    if (!target || target.querySelector(".state-provider-logo")) return;
    // Main provider cards may already include an authored logo image.
    // Do not inject a second copy beside the heading.
    var card = target.closest(".provider-card, article.card");
    // Wireless cards use explicitly authored official logo assets; never auto-inject a second logo.
    if (card && (card.classList.contains("wireless-provider-card") ||
        card.querySelector(".provider-logo, .state-provider-logo"))) return;
    var key = keyFor(label);
    if (!key || !logoFiles[key]) return;
    var img = document.createElement("img");
    img.className = "state-provider-logo";
    img.src = logoFiles[key];
    img.alt = label + " logo";
    img.loading = "lazy";
    img.style.width = "82px";
    img.style.height = "42px";
    img.style.objectFit = "contain";
    img.style.objectPosition = "left center";
    img.style.verticalAlign = "middle";
    img.style.marginRight = "10px";
    img.style.maxWidth = "100%";
    img.onerror = function(){ img.remove(); };
    target.insertBefore(img, target.firstChild);
  }
  // State templates use more than one card class (for example .card and
  // .provider-card), so cover both without touching city-navigation cards.
  document.querySelectorAll(".provider-card h3, article.card h3").forEach(function(h) {
    insertLogo(h, h.textContent);
  });
  // Provider comparison tables are not consistently wrapped in <main>.
  document.querySelectorAll("table tbody tr td:first-child").forEach(function(cell) {
    insertLogo(cell, cell.textContent);
  });
})();
