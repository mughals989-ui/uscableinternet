/* Cloudflare speed test controls. Loaded only on the speed-test page. */
var $ = function(id) { return document.getElementById(id); };

function setupSpeedTest() {
  var button = $("sb");
  if (!button) return;
  button.onclick = async function() {
    button.disabled = true;
    button.textContent = "Testing...";
    if ($("ss")) $("ss").textContent = "Running...";
    if ($("sd")) $("sd").textContent = "--";
    if ($("su")) $("su").textContent = "--";
    if ($("sp")) $("sp").textContent = "--";
    try {
      var base = "https://speed.cloudflare.com/";
      var startPing = performance.now();
      await fetch(base + "__down?bytes=0", {cache:"no-store"});
      if ($("sp")) $("sp").textContent = Math.round(performance.now() - startPing);
      var startDown = performance.now();
      var downRes = await fetch(base + "__down?bytes=25000000", {cache:"no-store"});
      var downBuf = await downRes.arrayBuffer();
      if ($("sd")) $("sd").textContent = (downBuf.byteLength * 8 / ((performance.now() - startDown) / 1000) / 1e6).toFixed(1);
      var data = new Uint8Array(10000000);
      var startUpload = performance.now();
      await fetch(base + "__up", {method:"POST", body:data});
      if ($("su")) $("su").textContent = (data.length * 8 / ((performance.now() - startUpload) / 1000) / 1e6).toFixed(1);
      if ($("ss")) $("ss").textContent = "Done.";
    } catch(error) {
      if ($("ss")) $("ss").textContent = "Test failed. Try again.";
    }
    button.disabled = false;
    button.textContent = "Test Again";
  };
}
setupSpeedTest();
