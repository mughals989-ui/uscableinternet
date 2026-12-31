const { chromium } = require("playwright");

const BASE = process.env.SITE_URL || "https://uscableinternet.com";
const PATHS = ["/", "/internet", "/fiber", "/tv", "/wireless", "/check-address", "/states", "/guides", "/about", "/contact", "/recommendation-request/", "/home-security/",
  // Files the site depends on.
  "/robots.txt", "/sitemap.xml", "/navigation.js", "/rural-lead-form.js", "/form-enhancements.js"];
const origin = new URL(BASE).origin;
const results = { checkedAt: new Date().toISOString(), baseUrl: BASE, pages: [], browserErrors: [], brokenAssets: [] };

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    // Browser contexts have no get(); page requests go through context.request.
    const { request } = await browser.newContext({ ignoreHTTPSErrors: false });
    for (const path of PATHS) {
      const url = new URL(path, BASE).toString();
      const started = Date.now();
      try {
        const response = await request.get(url, { timeout: 30000 });
        results.pages.push({ path, status: response.status(), latencyMs: Date.now() - started });
      } catch (error) {
        results.pages.push({ path, status: 0, latencyMs: Date.now() - started, error: String(error.message).slice(0, 180) });
      }
    }

    const page = await browser.newPage();
    // Automated checks must not be counted as visitors in Google Analytics.
    await page.route(/(google-analytics|analytics\.google)\.com\//, route => route.abort());
    page.on("pageerror", error => results.browserErrors.push(String(error.message).slice(0, 240)));
    page.on("requestfailed", req => {
      if (new URL(req.url()).origin === origin) results.brokenAssets.push({ url: req.url(), reason: req.failure()?.errorText || "request failed" });
    });
    page.on("response", response => {
      if (response.status() >= 400 && new URL(response.url()).origin === origin) {
        results.brokenAssets.push({ url: response.url(), status: response.status() });
      }
    });
    try {
      await page.goto(BASE + "/", { waitUntil: "load", timeout: 45000 });
      // Ads and analytics can keep connections open, so a page may never go fully idle.
      // Give late scripts up to 10 seconds; errors and broken files are still recorded.
      await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
    } catch (error) {
      results.browserErrors.push("Homepage browser load: " + String(error.message).slice(0, 180));
    }
    await page.close();

    const failedPages = results.pages.filter(item => item.status < 200 || item.status >= 400);
    const avgLatency = results.pages.length ? Math.round(results.pages.reduce((sum, item) => sum + item.latencyMs, 0) / results.pages.length) : 0;
    results.summary = {
      pagesChecked: results.pages.length,
      failedPages: failedPages.length,
      averagePageResponseMs: avgLatency,
      browserErrors: results.browserErrors.length,
      brokenAssets: results.brokenAssets.length,
      result: failedPages.length || results.browserErrors.length || results.brokenAssets.length ? "failure" : "success"
    };
    const fs = require("node:fs");
    fs.mkdirSync("monitoring-results", { recursive: true });
    fs.writeFileSync("monitoring-results/technical-health.json", JSON.stringify(results, null, 2));
    const lines = [
      "## USCableInternet technical health check",
      "",
      "- Checked: " + results.checkedAt,
      "- Pages checked: " + results.summary.pagesChecked,
      "- Failed pages: " + results.summary.failedPages,
      "- Average page response: " + results.summary.averagePageResponseMs + " ms",
      "- Browser JavaScript errors: " + results.summary.browserErrors,
      "- Broken same-origin assets/requests: " + results.summary.brokenAssets,
      "- Result: **" + results.summary.result.toUpperCase() + "**",
      "",
      "| Page | HTTP | Response time |",
      "|---|---:|---:|",
      ...results.pages.map(item => "| " + item.path + " | " + (item.status || "FAIL") + " | " + item.latencyMs + " ms |"),
      "",
      "Core Web Vitals are measured separately by the existing [Live Lighthouse audit workflow](https://github.com/mughals989-ui/uscableinternet/actions/workflows/lighthouse-audit.yml).",
      "The protected address-checker API is not probed without an authorized U.S. test session; API latency remains unmonitored."
    ];
    fs.writeFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n"));
    // Also print the details, so a failed run explains itself in the log.
    console.log(lines.join("\n"));
    if (results.browserErrors.length || results.brokenAssets.length) console.log(JSON.stringify({ browserErrors: results.browserErrors, brokenAssets: results.brokenAssets }, null, 2));
    if (results.summary.result !== "success") process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
