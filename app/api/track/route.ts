import { createHash, randomUUID } from "node:crypto";
import { bufferBeacons, MAX_VIEW_SECONDS, redis, statsDay, type Entry } from "@/lib/stats-buffer";
import { clientIp } from "@/lib/client-ip";
import { visitorCountry } from "@/lib/geo";
import { deriveKey } from "@/lib/keys";
import { SITE_URL } from "@/lib/site";

const BOT_RE = /bot|crawl|spider|slurp|preview|lighthouse|headless|curl|wget|python|axios|node-fetch/i;
// Never hash without a salt: without ANALYTICS_SALT, one is derived from the admin session secret.
const SALT = process.env.ANALYTICS_SALT || (process.env.ADMIN_SESSION_SECRET ? deriveKey("analytics", process.env.ADMIN_SESSION_SECRET).toString("hex") : "");
const SITE_HOST = new URL(SITE_URL).hostname.replace(/^www\./, "");
const VIEW_ID_RE = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const MAX_PAYLOAD_BYTES = 24 * 1024;
const MAX_EVENTS = 20;

function device(ua: string) {
  if (/ipad|tablet|(android(?!.*mobile))/i.test(ua)) return "Tablette";
  if (/mobi|iphone|android/i.test(ua)) return "Mobile";
  return "Ordinateur";
}

function browser(ua: string) {
  if (/edg\//i.test(ua)) return "Edge";
  if (/opr\/|opera/i.test(ua)) return "Opera";
  if (/samsungbrowser/i.test(ua)) return "Samsung";
  if (/firefox|fxios/i.test(ua)) return "Firefox";
  if (/chrome|crios/i.test(ua)) return "Chrome";
  if (/safari/i.test(ua)) return "Safari";
  return "Autre";
}

/** External referrer reduced to its host; internal and empty referrers are dropped. */
function referrerHost(value: unknown) {
  try {
    const host = new URL(String(value)).hostname.replace(/^www\./, "");
    return host && host !== SITE_HOST && host !== "localhost" ? host : null;
  } catch {
    return null;
  }
}

function cleanString(value: string, limit: number) {
  return value.replaceAll("\0", "").slice(0, limit).toWellFormed();
}

function cleanEvent(input: unknown, now: number, visitor: string, ua: string, ipCountry: string | null): Entry | null {
  if (!input || typeof input !== "object") return null;
  const body = input as Record<string, unknown>;
  const path = typeof body.path === "string" ? cleanString(body.path, 300) : "";
  if (!path.startsWith("/") || path.startsWith("/admin")) return null;

  // Batches are sent within ~10 s; the reported time is kept only if recent and on the same day.
  const reported = typeof body.at === "number" ? body.at : NaN;
  const t = reported >= now - 30_000 && reported <= now && statsDay(new Date(reported)) === statsDay(new Date(now)) ? reported : now;
  if (body.vital !== undefined) {
    if (!body.vital || typeof body.vital !== "object") return null;
    const { id, name, value, rating, navigationType } = body.vital as Record<string, unknown>;
    if (typeof id !== "string" || typeof name !== "string" || !["LCP", "INP", "CLS"].includes(name)
      || typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
    const metricId = cleanString(id, 100);
    if (!metricId) return null;
    return {
      kind: "vital", id: metricId,
      vital: {
        t, path, name, value, device: device(ua),
        rating: rating === "good" || rating === "needs-improvement" || rating === "poor" ? rating : null,
        navigation: typeof navigationType === "string" ? cleanString(navigationType, 32) : null,
      },
    };
  }

  const viewId = typeof body.viewId === "string" && VIEW_ID_RE.test(body.viewId) ? body.viewId : null;
  if (body.seconds !== undefined) {
    // Engaged time is tied to its view by id; capped again when the buffer is read.
    if (!viewId || typeof body.seconds !== "number" || !Number.isFinite(body.seconds) || body.seconds < 1) return null;
    return { kind: "duration", id: viewId, seconds: Math.min(Math.round(body.seconds), MAX_VIEW_SECONDS) };
  }
  const country = visitorCountry(body.tz, ipCountry);
  return {
    kind: "view",
    // A view without id (very old browser) is still counted, it just can't receive a duration.
    id: viewId ?? randomUUID(),
    view: {
      t, path, visitor, referrer: referrerHost(body.referrer),
      utm: typeof body.utm === "string" ? cleanString(body.utm, 100) || null : null,
      country: typeof country === "string" && /^[A-Z]{2}$/.test(country) ? country : null,
      device: device(ua), browser: browser(ua),
    },
  };
}

/**
 * Cookieless audience batches (page views, engaged time, Core Web Vitals) from components/analytics-events.ts.
 * Written to the Upstash Redis buffer only, rate limit included, in one round trip: Neon gets each day in one go
 * at night (lib/stats-flush.ts). The visitor id is a daily salted hash: unique visitors per day, nothing more.
 */
export async function POST(request: Request) {
  const ua = request.headers.get("user-agent") || "";
  const fetchSite = request.headers.get("sec-fetch-site");
  if (!redis || !SALT || BOT_RE.test(ua) || request.headers.get("sec-gpc") === "1" || request.headers.get("dnt") === "1"
    || fetchSite === "cross-site" || fetchSite === "same-site") return new Response(null, { status: 204 });

  if (Number(request.headers.get("content-length")) > MAX_PAYLOAD_BYTES) return new Response(null, { status: 413 });
  const raw = await request.text().catch(() => "");
  if (Buffer.byteLength(raw) > MAX_PAYLOAD_BYTES) return new Response(null, { status: 413 });

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (Array.isArray(body) && body.length > MAX_EVENTS) return new Response(null, { status: 413 });

  const ip = clientIp(request.headers);
  const now = Date.now();
  const visitor = createHash("sha256").update(`${SALT}|${statsDay(new Date(now))}|${ip}|${ua}`).digest("base64url").slice(0, 22);
  const country = request.headers.get("x-vercel-ip-country");
  const entries = (Array.isArray(body) ? body : [body]).flatMap((input) => {
    const entry = cleanEvent(input, now, visitor, ua, country);
    return entry ? [entry] : [];
  });
  if (!entries.length) return new Response(null, { status: 204 });

  try {
    if (!(await bufferBeacons(ip, entries))) return new Response(null, { status: 429 });
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("Stats buffer write failed:", error);
    return new Response(null, { status: 503 });
  }
}
