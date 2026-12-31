/* Address-checker results UI. Loaded only after provider data is returned. */
window.renderAvailability = function(area,place,stateName,list,note,isFallback) {
/* Self-hosted provider logos for address-checker results. Unknown providers
   retain the accessible initial mark rather than showing a guessed logo. */
var PROVIDER_RESULT_LOGOS = {
  "spectrum":"/spectrum.png","charter communications":"/spectrum.png",
  "verizon":"/assets/provider-logos/verizon.webp","verizon fios":"/assets/provider-logos/verizon.webp",
  "at t":"/assets/provider-logos/att.webp","att":"/assets/provider-logos/att.webp","at t fiber":"/assets/provider-logos/att.webp",
  "t mobile":"/assets/provider-logos/tmobile-fiber.png","xfinity":"/xfinity.png","comcast":"/xfinity.png",
  "hughesnet":"/hughesnet.png","cox":"/assets/provider-logos/cox-is-now-spectrum.webp","cox communications":"/assets/provider-logos/cox-is-now-spectrum.webp",
  "optimum":"/Optimum.png","altice":"/Optimum.png","frontier":"/assets/provider-logos/frontier.webp",
  "frontier fiber":"/assets/provider-logos/frontier.webp",
  "google fiber":"/assets/provider-logos/gfiber.webp","starlink":"/Starlink.png","viasat":"/Viasat.png",
  "brightspeed":"/assets/provider-logos/brightspeed.webp","kinetic":"/assets/provider-logos/kinetic-fiber.png",
  "windstream":"/assets/provider-logos/kinetic-fiber.png","astound":"/assets/provider-logos/astound-broadband.png",
  "astound broadband":"/assets/provider-logos/astound-broadband.png",
  "sparklight":"/assets/sparklight.png","shentel":"/assets/provider-logos/shentel.png","altafiber":"/assets/provider-logos/altafiber.png","hawaiian telcom":"/assets/provider-logos/hawaiian-telcom.png","ezee fiber":"/assets/provider-logos/ezee-fiber.png","clearwave":"/assets/provider-logos/clearwave-fiber.png","wow":"/assets/wow.png","wideopenwest":"/assets/wow.png",
  "ziply fiber":"/assets/provider-logos/ziply.webp","metronet":"/assets/provider-logos/metronet.png",
  "fidium":"/assets/provider-logos/fidium.webp","fidium fiber":"/assets/provider-logos/fidium.webp",
  "consolidated communications":"/assets/consolidated-communications.png",
  "gonetspeed":"/assets/gonetspeed.png","go net speed":"/assets/gonetspeed.png",
  "minternet":"/assets/minternet-logo.png","skywire":"/assets/skywire-networks-logo.png",
  "skywire networks":"/assets/skywire-networks-logo.png",
  "starry":"/assets/starry-internet-logo.png","starry internet":"/assets/starry-internet-logo.png",
  "smartway communications":"/assets/smart-way-communications.png",
  "mediacom":"/assets/self-hosted/image-f1c1357e24dea1de.webp","earthlink":"/assets/self-hosted/image-cf20122cc487b411.webp",
  "quantum fiber":"/assets/self-hosted/image-11512e9082b55b0b.webp","tds":"/assets/self-hosted/image-824dd8cb547406cc.webp","tds telecom":"/assets/self-hosted/image-824dd8cb547406cc.webp",
  "breezeline":"/assets/provider-logos/breezeline.webp","c spire":"/assets/provider-logos/c-spire.webp","rise broadband":"/assets/self-hosted/image-b3cb3959ecb4787f.webp",
  "nextlink":"/assets/self-hosted/image-f348f8c13d1f4414.webp","geolinks":"/assets/self-hosted/image-22d97ed42f9b28cb.webp","wisper":"/assets/self-hosted/image-d4de803ebc77cd6b.webp","wisper internet":"/assets/self-hosted/image-d4de803ebc77cd6b.webp",
  "resound networks":"/assets/self-hosted/image-ebc01dc5c96192a5.webp"
};

function resultProviderLogo(name) {
  var key = String(name || "").toLowerCase()
    .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
  return PROVIDER_RESULT_LOGOS[key] || "";
}

  var rows = [["Address",area.street],["City",area.city],["County",area.county],["State",stateName ? stateName + " (" + area.state + ")" : area.state],["ZIP code",area.zip]];
  var result = $("res");
  var filters = [["all","All"],["Fiber","Fiber"],["Cable","Cable"],["Fixed Wireless","Fixed wireless"],["Satellite","Satellite"],["DSL","DSL"]];
  result.innerHTML =
    '<section class="area availability-summary"><div class="availability-summary-top"><div><span class="availability-eyebrow">YOUR LOCAL INTERNET REPORT</span><h2>Internet providers near ' + esc(place) + '</h2><p class="nt">' + esc(isFallback ? list.length + " provider websites to check — availability not verified." : list.length + " provider/technology listings found from FCC Broadband Map data.") + '</p></div><a class="fcc" href="https://broadbandmap.fcc.gov/home" target="_blank" rel="noopener">View FCC map ↗</a></div>' +
    '<dl class="availability-location">' + rows.filter(function(row){return row[1];}).map(function(row){return '<div><dt>'+row[0]+'</dt><dd>'+esc(row[1])+'</dd></div>';}).join("") + '</dl>' +
    '<p class="availability-disclaimer">' + esc(note) + ' Speeds are reported maximums for the mapped area, not guaranteed speeds at your home. Prices are not provided by this coverage dataset.</p></section>' +
    '<section class="availability-list-section"><div class="availability-list-heading"><div><h2>Compare available provider options</h2><p>Filter by connection type and compare reported speeds.</p></div><label class="availability-sort-label">Sort by <select id="availability-sort"><option value="speed">Fastest reported speed</option><option value="name">Provider name</option><option value="technology">Connection type</option></select></label></div>' +
    '<div class="chips rchips" aria-label="Filter providers by connection type">' +
    filters.map(function(c,i){return '<button type="button" class="chip'+(i?"":" on")+'" data-f="'+c[0]+'" aria-pressed="'+(!i)+'">'+c[1]+'</button>';}).join("") +
    '</div><p class="availability-count" id="availability-count" aria-live="polite"></p><div id="rlist" class="provider-results"></div></section>';

  function draw(filter) {
    var filtered=list.filter(function(p){
      if(filter==="all") return true;
      var tech=p.tech.toLowerCase();
      if(filter==="fixed wireless") return tech.indexOf("wireless")!==-1;
      if(filter==="satellite") return tech.indexOf("satellite")!==-1;
      return tech.indexOf(filter.toLowerCase())!==-1;
    });
    // Keep the Cable tab useful even when FCC internet coverage data has no cable ISPs:
    // DIRECTV and DISH are shown as TV choices, not misrepresented as cable internet.
    if(filter==="Cable") {
      filtered = filtered.concat([
        {name:"DIRECTV",tech:"TV service (satellite / streaming)",speed:"TV packages — check current lineup",url:"https://www.directv.com/packages/",download:-1,category:"TV provider"},
        {name:"DISH Network",tech:"TV service (satellite)",speed:"TV packages — check current lineup",url:"https://www.dish.com/",download:-1,category:"TV provider"}
      ]);
    }
    var sort = $("availability-sort") ? $("availability-sort").value : "speed";
    filtered.sort(function(a,b){
      if(sort==="name") return a.name.localeCompare(b.name);
      if(sort==="technology") return a.tech.localeCompare(b.tech) || b.download-a.download;
      return b.download-a.download || a.name.localeCompare(b.name);
    });
    $("availability-count").textContent = "Showing " + filtered.length + " options (including TV providers where relevant)";
    $("rlist").innerHTML=filtered.length?filtered.map(function(p,index){
      var logoPath=resultProviderLogo(p.name);
      var logo=logoPath
        ? '<img class="result-provider-logo" src="'+esc(logoPath)+'" alt="'+esc(p.name)+' logo" loading="lazy" width="112" height="54">'
        : '<span class="result-provider-mark" aria-hidden="true">'+esc(p.name.charAt(0).toUpperCase())+'</span>';
      var isTv=p.category==="TV provider";
      var speed=p.speed==="Speed not reported" ? "Not reported" : esc(p.speed);
      var rank=!isTv&&index===0&&p.download>=0&&sort==="speed" ? '<span class="result-provider-rank">Fastest reported</span>' : "";
      var official=p.url?'<a class="result-provider-cta" href="'+esc(p.url)+'" target="_blank" rel="noopener noreferrer">Check plans on provider site</a>':'<span class="result-provider-unavailable">Provider website not verified</span>';
      var details='<details class="result-provider-details"><summary>Service and pricing details</summary><div class="result-provider-detail-body"><p><strong>Service:</strong> '+esc(p.tech)+'</p>'+(isTv?'':'<p><strong>'+(isFallback?'Availability check:':'Reported speed:')+'</strong> '+(isFallback?'Not verified — check directly with the provider.':esc(p.speed))+'</p>')+'<p><strong>Monthly price:</strong> Not supplied by the FCC coverage dataset. Check the provider for current address-specific offers, equipment fees and terms.</p>'+(isTv?'<p>TV service is listed as an additional option; it is not an internet connection and is not included in FCC internet coverage results.</p>':(isFallback?'<p>This is a general provider directory, not a result confirming service at this address. Use the provider’s own address checker before ordering.</p>':'<p>Coverage is reported for a nearby FCC map location. It does not confirm that the provider can connect this exact home.</p>'))+'</div></details>';
      return '<article class="result-provider-card"><div class="result-provider-main"><div class="result-provider-brand">'+logo+'<div class="result-provider-name-wrap">'+rank+'<h3>'+esc(p.name)+'</h3><p class="result-provider-sub">'+esc(p.category || "Internet service provider")+'</p></div></div><div class="result-provider-metrics"><div><span class="result-provider-label">'+(isTv?'Service type':'Maximum reported download')+'</span><strong>'+(isTv?'TV service':speed)+'</strong></div><div><span class="result-provider-label">'+(isTv?'Delivery':'Network type')+'</span><strong>'+esc(p.tech)+'</strong></div><div><span class="result-provider-label">Monthly price</span><strong>Check provider</strong></div></div><div class="result-provider-actions">'+official+'</div></div>'+details+'</article>';
    }).join(""):'<div class="availability-empty"><strong>No providers found for this connection type.</strong><p>Choose another filter to see the other reported options.</p></div>';
  }
  draw("all");
  var sortControl=$("availability-sort");
  if(sortControl) sortControl.addEventListener("change",function(){
    var active=document.querySelector(".rchips .chip.on");
    draw(active ? active.dataset.f : "all");
  });
  document.querySelectorAll(".rchips .chip").forEach(function(button){
    button.onclick=function(){
      document.querySelectorAll(".rchips .chip").forEach(function(item){
        var active=item===button;
        item.classList.toggle("on",active);
        item.setAttribute("aria-pressed",active?"true":"false");
      });
      draw(button.dataset.f);
    };
  });
}

