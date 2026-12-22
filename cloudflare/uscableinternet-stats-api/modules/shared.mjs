export const VAPID_PUBLIC_KEY = "BNtOfHz1vD-GdsgrxVqd7XxVt1rHgZMe6b2jmveS39XoqixW2zUCwRmXhICnINs2NTia53EVfzAPpLaIjUPMFUU";
export const ISSUER = "https://twilight-bread-9f85.cloudflareaccess.com";
export const AUDIENCE = "17e757229e056098262923e380cca0a0112b0a81c98df14840ba74c7c0917b02";
let jwksCache = null, jwksFetchedAt = 0;
function decode64url(value) {
  const raw = atob(value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "="));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
export async function authorized(request) {
  try {
    const token = request.headers.get("Cf-Access-Jwt-Assertion");
    if (!token) return false;
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const header = JSON.parse(new TextDecoder().decode(decode64url(parts[0])));
    const claims = JSON.parse(new TextDecoder().decode(decode64url(parts[1])));
    const now = Date.now() / 1000;
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid ||
        claims.iss !== ISSUER || !Number.isFinite(claims.exp) || claims.exp <= now ||
        (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || claims.nbf > now)) ||
        claims.email !== "info@uscableinternet.com" ||
        !audiences.includes(AUDIENCE)) return false;
    if (!jwksCache || Date.now() - jwksFetchedAt > 3600000) {
      const response = await fetch(ISSUER + "/cdn-cgi/access/certs");
      if (!response.ok) return false;
      jwksCache = await response.json();
      jwksFetchedAt = Date.now();
    }
    const jwk = jwksCache.keys.find(key => key.kid === header.kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey("jwk", jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, decode64url(parts[2]),
      new TextEncoder().encode(parts[0] + "." + parts[1]));
  } catch {
    return false;
  }
}
export const json = (data, status = 200) => Response.json(data, {
  status,
  headers: {
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'"
  }
});




export const CRM_STATUSES = new Set(["new","contacted","qualified","proposal","won","lost"]);
export const CRM_PRIORITIES = new Set(["low","normal","high"]);
export const cleanText = (value, max=500) => value == null ? null : String(value).replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,max) || null;
export const validDate = value => {
  if (value == null || value === "") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
};

