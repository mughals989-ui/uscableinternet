const ADMIN_IPS = new Set([
  "119.156.96.241",
  "119.157.135.20",
  "39.45.40.137",
  "182.180.23.238"
]);

export default {
  async fetch(request, env) {
    const allowedOrigins = [
      "https://uscableinternet.com",
      "https://www.uscableinternet.com"
    ];

    const origin = request.headers.get("Origin");
    const headers = {
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin",
      "Cache-Control": "no-store"
    };

    // This Worker also has a public workers.dev hostname, outside the zone WAF.
    // Enforce the same US-only policy here and preserve the owner's WAF allowlist.
    const clientIp = request.headers.get("CF-Connecting-IP") || "";
    const country = request.cf && request.cf.country;
    if (country !== "US" && !ADMIN_IPS.has(clientIp)) {
      return Response.json(
        { error: "Availability service is available to U.S. visitors only." },
        { status: 403, headers }
      );
    }

    // CORS is not an access-control boundary, but it prevents other browser
    // origins from reading the response. Require the site's Origin header.
    if (!origin || !allowedOrigins.includes(origin)) {
      return new Response("Forbidden", { status: 403, headers });
    }
    headers["Access-Control-Allow-Origin"] = origin;

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }

    if (request.method !== "GET") {
      return new Response("Method not allowed", {
        status: 405,
        headers
      });
    }

    if (!env.BROADBANDMAP_API_KEY) {
      return Response.json(
        { error: "API key is not configured." },
        { status: 500, headers }
      );
    }

    const url = new URL(request.url);
    const latText = url.searchParams.get("lat");
    const lngText = url.searchParams.get("lng");
    const lat = Number(latText);
    const lng = Number(lngText);

    if (
      latText === null || lngText === null ||
      latText.trim() === "" || lngText.trim() === "" ||
      !Number.isFinite(lat) || !Number.isFinite(lng) ||
      lat < -90 || lat > 90 ||
      lng < -180 || lng > 180
    ) {
      return Response.json(
        { error: "Valid latitude and longitude are required." },
        { status: 400, headers }
      );
    }

    const apiUrl = new URL(
      "https://broadbandmap.com/api/v1/location/internet"
    );
    apiUrl.searchParams.set("lat", String(lat));
    apiUrl.searchParams.set("lng", String(lng));

    try {
      const upstream = await fetch(apiUrl.toString(), {
        headers: {
          "Authorization": `Bearer ${env.BROADBANDMAP_API_KEY}`
        }
      });

      const body = await upstream.text();

      return new Response(body, {
        status: upstream.status,
        headers: {
          ...headers,
          "Content-Type": upstream.headers.get("Content-Type") ||
            "application/json"
        }
      });
    } catch {
      return Response.json(
        { error: "Availability service could not be reached." },
        { status: 502, headers }
      );
    }
  }
};
