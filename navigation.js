(function () {
  function initializeMobileNavigation() {
    var header = document.querySelector("header");
    if (!header) return;
    var toggle = header.querySelector(".nav-toggle");
    var navigation = header.querySelector("#primary-navigation");
    if (!toggle || !navigation) return;
    if (!navigation.querySelector('a[href="/streaming"]')) {
      var streamingLink = document.createElement("a");
      streamingLink.href = "/streaming";
      streamingLink.textContent = "Streaming";
      streamingLink.setAttribute("aria-label", "Streaming services");
      var tvLink = navigation.querySelector('a[href="/tv"]');
      if (tvLink && tvLink.parentNode === navigation) tvLink.insertAdjacentElement("afterend", streamingLink);
      else navigation.insertBefore(streamingLink, navigation.firstChild);
    }

    var mobileQuery = window.matchMedia("(max-width: 900px)");

    function closeMenu() {
      toggle.setAttribute("aria-expanded", "false");
      navigation.classList.remove("is-open");
    }

    function syncViewport() {
      header.classList.add("mobile-nav-ready");
      if (!mobileQuery.matches) closeMenu();
    }

    toggle.addEventListener("click", function () {
      var isOpen = toggle.getAttribute("aria-expanded") === "true";
      toggle.setAttribute("aria-expanded", String(!isOpen));
      navigation.classList.toggle("is-open", !isOpen);
    });

    navigation.addEventListener("click", function (event) {
      if (event.target.closest("a")) closeMenu();
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") {
        closeMenu();
        toggle.focus();
      }
    });

    if (typeof mobileQuery.addEventListener === "function") {
      mobileQuery.addEventListener("change", syncViewport);
    } else if (typeof mobileQuery.addListener === "function") {
      mobileQuery.addListener(syncViewport);
    }

    syncViewport();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeMobileNavigation);
  } else {
    initializeMobileNavigation();
  }
})();