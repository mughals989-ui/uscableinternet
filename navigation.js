(function () {
  function initializeMobileNavigation() {
    var header = document.querySelector("header");
    if (!header) return;
    var toggle = header.querySelector(".nav-toggle");
    var navigation = header.querySelector("#primary-navigation");
    if (!toggle || !navigation) return;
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
        // If a category submenu is open, let its handler close that submenu
        // and restore focus to its summary. A second Escape closes the drawer.
        var openSubmenu = navigation.querySelector("details.nav-menu[open]");
        if (openSubmenu) return;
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

  // Keep the four public dropdowns mutually exclusive. The shared details
  // name attribute provides native grouping; toggle listeners provide a fallback
  // for browsers that do not implement named details groups.
  function initializeDropdownNavigation() {
    var navigation = document.querySelector("#primary-navigation");
    if (!navigation) return;
    var menus = Array.prototype.slice.call(navigation.querySelectorAll("details.nav-menu"));
    if (!menus.length) return;

    menus.forEach(function (menu) {
      menu.setAttribute("name", "primary-navigation");
      menu.addEventListener("toggle", function () {
        if (!menu.open) return;
        menus.forEach(function (other) {
          if (other !== menu && other.open) other.open = false;
        });
      });
    });

    function closeOpenMenus() {
      menus.forEach(function (menu) {
        if (menu.open) menu.open = false;
      });
    }

    // Close the previous menu synchronously before the summary's default
    // action opens the newly selected menu (works even without native grouping).
    navigation.addEventListener("click", function (event) {
      var target = event.target;
      menus.forEach(function (menu) {
        var summary = menu.querySelector("summary");
        if (summary && (summary === target || summary.contains(target)) && !menu.open) {
          menus.forEach(function (other) {
            if (other !== menu && other.open) other.open = false;
          });
        }
      });
    });

    document.addEventListener("click", function (event) {
      var target = event.target;
      var clickedInsideMenu = menus.some(function (menu) {
        return target && (menu === target || menu.contains(target));
      });
      if (!clickedInsideMenu) closeOpenMenus();
    }, true);

    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape" && event.keyCode !== 27) return;
      var openMenu = null;
      for (var index = 0; index < menus.length; index += 1) {
        if (menus[index].open) {
          openMenu = menus[index];
          break;
        }
      }
      if (!openMenu) return;
      event.preventDefault();
      closeOpenMenus();
      var summary = openMenu.querySelector("summary");
      if (summary) summary.focus();
    });
  }

  // Some provider-logo files were saved as HTML documents instead of images.
  // Replace failed self-hosted provider logos with an accessible text lockup,
  // including images that failed before this deferred script executed.
  function replaceUnavailableProviderLogo(image) {
    if (!(image instanceof HTMLImageElement) ||
        !image.matches('img[src*="/assets/provider-logos/"]') ||
        image.dataset.logoFallbackApplied === "true") return;

    var label = String(image.alt || "Provider").replace(/\s+logo$/i, "").trim() || "Provider";
    var fallback = document.createElement("span");
    fallback.className = "provider-logo-fallback";
    fallback.setAttribute("role", "img");
    fallback.setAttribute("aria-label", label + " logo unavailable");
    fallback.textContent = label;
    fallback.style.cssText = [
      "display:inline-flex",
      "align-items:center",
      "justify-content:center",
      "min-height:36px",
      "min-width:44px",
      "max-width:100%",
      "padding:4px 10px",
      "border:1px solid #e2e8f0",
      "border-radius:6px",
      "background:#f8fafc",
      "color:#334155",
      "font-weight:700",
      "font-size:13px",
      "line-height:1.2",
      "white-space:normal",
      "overflow-wrap:anywhere"
    ].join(";");

    image.dataset.logoFallbackApplied = "true";
    image.replaceWith(fallback);
  }

  document.addEventListener("error", function (event) {
    replaceUnavailableProviderLogo(event.target);
  }, true);

  function scanUnavailableProviderLogos() {
    document.querySelectorAll('img[src*="/assets/provider-logos/"]').forEach(function (image) {
      if (image.complete && image.naturalWidth === 0) {
        replaceUnavailableProviderLogo(image);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", scanUnavailableProviderLogos, { once: true });
  } else {
    scanUnavailableProviderLogos();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeMobileNavigation);
    document.addEventListener("DOMContentLoaded", initializeDropdownNavigation);
  } else {
    initializeMobileNavigation();
    initializeDropdownNavigation();
  }

  // Load shared browser autofill and ZIP-to-timezone enhancements on public pages only.
  if (window.location.pathname.indexOf("/admin/") !== 0) {
    var formEnhancements = document.createElement("script");
    formEnhancements.src = "/form-enhancements.js?v=4";
    formEnhancements.defer = true;
    document.head.appendChild(formEnhancements);
  }

  // Keep the public live-chat widget off the private CRM workspace.
  // Public pages retain the existing widget behavior.
  if (window.location.pathname.indexOf("/admin/stats/") !== 0) {
    var liveChatScript = document.createElement("script");
    liveChatScript.src = "/live-chat.js?v=4";
    liveChatScript.async = true;
    document.head.appendChild(liveChatScript);
  }
})();