import "server-only";
import { Redis } from "@upstash/redis";
import { TIMEZONE } from "./site";

/**
 * Buffer of the audience beacons (Upstash Redis), one set of keys per day. Neon is only written once a night,
 * by the "stats-flush" schedule (lib/stats-flush.ts), so visitors never wake the database up.
 * Same design as the Oxmad Digital site; keys are prefixed so a shared Upstash database can't mix the sites.
 */

const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;

/** Null when the buffer isn't configured (e.g. locally without the variables): beacons are then ignored. */
export const redis = url && token ? new Redis({ url, token }) : null;

/** Engaged time credited to one view is capped, as a forgotten tab isn't attention. */
export const MAX_VIEW_SECONDS = 1800;

const PREFIX = "bitumad:stats";
const DAYS_KEY = `${PREFIX}:days`;
const viewsKey = (day: string) => `${PREFIX}:${day}:views`;
const durationsKey = (day: string) => `${PREFIX}:${day}:durations`;
const vitalsKey = (day: string) => `${PREFIX}:${day}:vitals`;

export type BufferedView = {
  t: number;
  path: string;
  referrer: string | null;
  utm: string | null;
  visitor: string;
  country: string | null;
  device: string;
  browser: string;
};

export type BufferedVital = {
  t: number;
  path: string;
  name: string;
  value: number;
  rating: string | null;
  navigation: string | null;
  device: string;
};

export type Entry =
  | { kind: "view"; id: string; view: BufferedView }
  | { kind: "duration"; id: string; seconds: number }
  | { kind: "vital"; id: string; vital: BufferedVital };

/** Calendar day in the site's time zone (YYYY-MM-DD), the unit of the buffer and of the daily aggregates. */
export function statsDay(date = new Date()) {
  return date.toLocaleDateString("en-CA", { timeZone: TIMEZONE });
}

/**
 * Rate limit (per IP and minute, one hit per batch) and write a whole batch in one round trip.
 * ARGV after the limit and the day: triples of kind (v = view, d = duration, w = web vital), id, value.
 * A duration lands in the day it is received: one sent after midnight for a view of the day before finds
 * no view at the nightly flush and is dropped.
 */
const WRITE_SCRIPT = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], 60) end
if n > tonumber(ARGV[1]) then return 0 end
redis.call('SADD', KEYS[2], ARGV[2])
for i = 3, #ARGV, 3 do
  local kind, id, value = ARGV[i], ARGV[i + 1], ARGV[i + 2]
  if kind == 'v' then redis.call('HSET', KEYS[3], id, value)
  elseif kind == 'd' then redis.call('HINCRBY', KEYS[4], id, value)
  else redis.call('HSET', KEYS[5], id, value) end
end
return 1`;

const RATE_LIMIT = 120; // batches per minute and IP

/** Returns false when the IP is over the rate limit (nothing written). */
export async function bufferBeacons(ip: string, entries: Entry[]) {
  if (!redis || entries.length === 0) return true;
  const day = statsDay();
  const args: (string | number)[] = [RATE_LIMIT, day];
  for (const entry of entries) {
    if (entry.kind === "view") args.push("v", entry.id, JSON.stringify(entry.view));
    else if (entry.kind === "vital") args.push("w", entry.id, JSON.stringify(entry.vital));
    else args.push("d", entry.id, entry.seconds);
  }
  const keys = [`${PREFIX}:rl:${ip}`, DAYS_KEY, viewsKey(day), durationsKey(day), vitalsKey(day)];
  return (await redis.eval(WRITE_SCRIPT, keys, args)) === 1;
}

/** Writes entries to a given day, without rate limit (transition from R2: lib/stats-legacy-r2.ts). */
export async function appendToBuffer(day: string, entries: Entry[]) {
  if (!redis || entries.length === 0) return;
  const pipeline = redis.pipeline().sadd(DAYS_KEY, day);
  for (const entry of entries) {
    if (entry.kind === "view") pipeline.hset(viewsKey(day), { [entry.id]: JSON.stringify(entry.view) });
    else if (entry.kind === "vital") pipeline.hset(vitalsKey(day), { [entry.id]: JSON.stringify(entry.vital) });
    else pipeline.hincrby(durationsKey(day), entry.id, entry.seconds);
  }
  await pipeline.exec();
}

/** Row shapes handed to SQL as JSON (json_to_recordset), matching the page_views and web_vitals columns. */
export type ViewRow = {
  created_at: string;
  path: string;
  referrer: string | null;
  utm_source: string | null;
  visitor: string;
  country: string | null;
  device: string;
  browser: string;
  duration: number;
};
export type VitalRow = {
  metric_id: string;
  created_at: string;
  path: string;
  name: string;
  value: number;
  rating: string | null;
  navigation_type: string | null;
  device: string;
};

export type StatsBuffer = { days: string[]; views: ViewRow[]; vitals: VitalRow[] };

/** Buffered days matching `keep` (all by default), read in one round trip. */
export async function readBuffer(keep: (day: string) => boolean = () => true): Promise<StatsBuffer> {
  if (!redis) return { days: [], views: [], vitals: [] };
  const days = (await redis.smembers(DAYS_KEY)).filter(keep).sort();
  if (days.length === 0) return { days, views: [], vitals: [] };

  const pipeline = redis.pipeline();
  for (const day of days) {
    pipeline.hgetall(viewsKey(day)).hgetall(durationsKey(day)).hgetall(vitalsKey(day));
  }
  const results = (await pipeline.exec()) as (Record<string, unknown> | null)[];

  const views: ViewRow[] = [];
  // A metric updated after midnight sits in two days: one row, the first date, the latest value.
  const vitals = new Map<string, VitalRow>();
  days.forEach((_, i) => {
    const dayViews = (results[i * 3] ?? {}) as Record<string, BufferedView>;
    const durations = (results[i * 3 + 1] ?? {}) as Record<string, number>;
    const dayVitals = (results[i * 3 + 2] ?? {}) as Record<string, BufferedVital>;
    for (const [id, v] of Object.entries(dayViews)) {
      views.push({
        created_at: new Date(v.t).toISOString(),
        path: v.path,
        referrer: v.referrer,
        utm_source: v.utm,
        visitor: v.visitor,
        country: v.country,
        device: v.device,
        browser: v.browser,
        duration: Math.min(Number(durations[id]) || 0, MAX_VIEW_SECONDS),
      });
    }
    for (const [id, v] of Object.entries(dayVitals)) {
      vitals.set(id, {
        metric_id: id,
        created_at: vitals.get(id)?.created_at ?? new Date(v.t).toISOString(),
        path: v.path,
        name: v.name,
        value: v.value,
        rating: v.rating,
        navigation_type: v.navigation,
        device: v.device,
      });
    }
  });
  return { days, views, vitals: [...vitals.values()] };
}

/** Drops days once they are safely in the database. */
export async function clearBuffer(days: string[]) {
  if (!redis || days.length === 0) return;
  await redis.del(...days.flatMap((d) => [viewsKey(d), durationsKey(d), vitalsKey(d)]));
  await redis.srem(DAYS_KEY, ...days);
}
