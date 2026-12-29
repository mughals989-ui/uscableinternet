/* Browser-native form autofill and ZIP-to-callback-timezone assistance. */
(function () {
  "use strict";
  function identifyField(field) {
    var hint = [field.name, field.id, field.autocomplete, field.getAttribute("aria-label"), field.placeholder, field.labels && Array.from(field.labels).map(function (l) { return l.textContent; }).join(" ")].join(" ").toLowerCase();
    if (/e-?mail/.test(hint)) return "email";
    if (/phone|mobile|tel/.test(hint)) return "tel";
    if (/first.?name/.test(hint)) return "given-name";
    if (/last.?name|surname/.test(hint)) return "family-name";
    if (/full.?name|customer.?name|\\bname\\b/.test(hint)) return "name";
    if (/zip|postal.?code/.test(hint)) return "postal-code";
    if (/address.?line.?2|apt|suite|unit/.test(hint)) return "address-line2";
    if (/street|address.?line.?1/.test(hint)) return "address-line1";
    if (/city|town/.test(hint)) return "address-level2";
    if (/state|province/.test(hint)) return "address-level1";
    if (/company|business/.test(hint)) return "organization";
    return "";
  }
  function setupBrowserAutofill() {
    document.querySelectorAll("form").forEach(function (form) {
      form.setAttribute("autocomplete", "on");
      form.querySelectorAll("input,select,textarea").forEach(function (field) {
        if (field.hasAttribute("autocomplete") && field.getAttribute("autocomplete") !== "off") return;
        var token = identifyField(field);
        if (token) field.setAttribute("autocomplete", token);
      });
    });
  }
  function setupUSPhoneValidation() {
    document.querySelectorAll('input[type="tel"]').forEach(function (field) {
      field.setAttribute("inputmode", "tel");
      field.setAttribute("maxlength", "18");
      field.setAttribute("pattern", "(?:\\+?1[ .-]?)?(?:\\([2-9][0-9]{2}\\)|[2-9][0-9]{2})[ .-]?[2-9][0-9]{2}[ .-]?[0-9]{4}");
      field.setAttribute("title", "Enter a valid 10-digit U.S. phone number. You may include +1.");
      function limitDigits() {
        var raw = field.value;
        var digits = raw.replace(/\D/g, "");
        var maxDigits = digits.charAt(0) === "1" ? 11 : 10;
        if (digits.length <= maxDigits) return;
        var kept = 0;
        field.value = raw.replace(/\d/g, function (digit) {
          if (kept >= maxDigits) return "";
          kept += 1;
          return digit;
        });
      }
      function validate() {
        var digits = field.value.replace(/\D/g, "");
        if (!digits) { field.setCustomValidity(""); return; }
        if (digits.length === 11 && digits.charAt(0) === "1") digits = digits.slice(1);
        var valid = /^[2-9][0-9]{2}[2-9][0-9]{6}$/.test(digits);
        field.setCustomValidity(valid ? "" : "Enter a valid 10-digit U.S. phone number. You may include +1.");
      }
      field.addEventListener("input", function () { limitDigits(); validate(); });
      field.addEventListener("change", validate);
    });
    document.addEventListener("submit", function (event) {
      var form = event.target;
      if (!form.matches("[data-rural-lead]")) return;
      var field = form.querySelector('input[type="tel"]');
      if (!field || !field.value.trim()) return;
      var digits = field.value.replace(/\D/g, "");
      if (digits.length === 11 && digits.charAt(0) === "1") digits = digits.slice(1);
      if (!/^[2-9][0-9]{2}[2-9][0-9]{6}$/.test(digits)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        field.setCustomValidity("Enter a valid 10-digit U.S. phone number. You may include +1.");
        field.reportValidity();
        return;
      }
      field.setCustomValidity("");
      field.value = digits;
    }, true);
  }
  function zoneChoice(iana) {
    if (!iana) return "";
    if (/^America\/(Adak|Anchorage|Juneau|Metlakatla|Nome|Sitka|Yakutat)$/.test(iana)) return "AKT";
    if (iana === "Pacific/Honolulu") return "HT";
    if (/^America\/(Los_Angeles|Vancouver|Tijuana)$/.test(iana)) return "PT";
    if (/^America\/(Denver|Boise|Phoenix|Edmonton|Creston|Yellowknife)$/.test(iana)) return "MT";
    if (/^America\/(Chicago|Winnipeg|Regina|Matamoros|Mexico_City)$/.test(iana)) return "CT";
    if (/^America\//.test(iana)) return "ET";
    return "";
  }
  function setupZipTimezone() {
    document.querySelectorAll("form").forEach(function (form) {
      var zip = form.querySelector('input[name*="zip" i],input[id*="zip" i],input[autocomplete="postal-code"]');
      var timezone = form.querySelector('select[name*="timezone" i],select[id*="timezone" i]');
      if (!zip || !timezone || zip.dataset.timezoneLookupReady === "true") return;
      zip.dataset.timezoneLookupReady = "true";
      var requestId = 0, lastZip = "";
      async function lookup() {
        var value = zip.value.trim();
        if (!/^\d{5}$/.test(value) || value === lastZip) return;
        lastZip = value;
        var id = ++requestId;
        zip.setAttribute("aria-busy", "true");
        try {
          var postalResponse = await fetch("https://api.zippopotam.us/us/" + encodeURIComponent(value), {headers: {"Accept": "application/json"}});
          if (!postalResponse.ok) throw new Error("ZIP lookup unavailable");
          var postal = await postalResponse.json();
          var place = postal.places && postal.places[0];
          if (!place || id !== requestId) return;
          var lat = Number(place.latitude), lon = Number(place.longitude);
          if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
          var timeResponse = await fetch("https://timeapi.io/api/TimeZone/coordinate?latitude=" + encodeURIComponent(lat) + "&longitude=" + encodeURIComponent(lon), {headers: {"Accept": "application/json"}});
          if (!timeResponse.ok) throw new Error("Timezone lookup unavailable");
          var timeData = await timeResponse.json();
          var iana = timeData.timeZone || timeData.timezone || timeData.ianaTimeId;
          var choice = zoneChoice(iana);
          if (id !== requestId || !choice) return;
          var option = Array.from(timezone.options).find(function (item) { return item.value === choice; });
          if (option) {
            timezone.value = choice;
            timezone.dispatchEvent(new Event("change", {bubbles: true}));
            timezone.dataset.autofilledFromZip = value;
            timezone.setCustomValidity("");
          }
        } catch (_) {
          // Manual selection remains available if a public lookup is unavailable.
        } finally {
          if (id === requestId) zip.removeAttribute("aria-busy");
        }
      }
      zip.addEventListener("change", lookup);
      zip.addEventListener("blur", lookup);
    });
  }
  function init() { setupBrowserAutofill(); setupUSPhoneValidation(); setupZipTimezone(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, {once: true});
  else init();
})();
