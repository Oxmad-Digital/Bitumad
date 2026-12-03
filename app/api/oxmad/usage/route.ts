import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { db, emailsSent } from "@/lib/db";
import { TIMEZONE } from "@/lib/site";
import { readBuffer, statsDay } from "@/lib/stats-buffer";

export const dynamic = "force-dynamic";

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function authorized(request: Request) {
  const token = process.env.OXMAD_USAGE_TOKEN ?? "";
  if (token.length < 20) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${token}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Unique visitors per day (Madagascar time), summed over the month. A day counts once, from the first source
 * that has it: the nightly aggregates (visitors_daily), else the raw rows not rolled up yet (legacy page_views
 * plus the Redis buffer, i.e. today or a day whose flush failed).
 */
async function countVisits(month: string): Promise<number> {
  const sql = db();
  if (!sql) throw new Error("DATABASE_URL is not configured");

  const [aggregated, legacy, buffer] = await Promise.all([
    sql`SELECT to_char(day, 'YYYY-MM-DD') AS day, sum(visitors)::int AS n FROM visitors_daily
      WHERE to_char(day, 'YYYY-MM') = ${month} GROUP BY day`,
    sql`SELECT to_char((created_at AT TIME ZONE ${TIMEZONE})::date, 'YYYY-MM-DD') AS day, visitor FROM page_views
      WHERE to_char(created_at AT TIME ZONE ${TIMEZONE}, 'YYYY-MM') = ${month}
      GROUP BY 1, 2`,
    readBuffer((day) => day.startsWith(`${month}-`)),
  ]);

  const perDay = new Map<string, number>(aggregated.map((r) => [String(r.day), Number(r.n)]));
  const pending = new Map<string, Set<string>>();
  const add = (day: string, visitor: string) => {
    if (perDay.has(day)) return;
    if (!pending.has(day)) pending.set(day, new Set());
    pending.get(day)!.add(visitor);
  };
  for (const r of legacy) add(String(r.day), String(r.visitor));
  for (const v of buffer.views) add(statsDay(new Date(v.created_at)), v.visitor);

  let total = 0;
  for (const n of perDay.values()) total += n;
  for (const visitors of pending.values()) total += visitors.size;
  return total;
}

/**
 * Read every night by the Oxmad ERP. `emails` (accepted by Plunk) is left out when its counter can't be read,
 * so the ERP keeps manual entry.
 */
export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const month = new URL(request.url).searchParams.get("month") ?? "";
  if (!MONTH_RE.test(month)) return NextResponse.json({ error: "Paramètre month invalide (AAAA-MM)" }, { status: 400 });
  const emails = emailsSent(month).catch((error) => {
    console.error("Email usage counter unavailable:", error);
    return undefined;
  });
  try {
    const visits = await countVisits(month);
    return NextResponse.json({ month, visits, emails: await emails }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Visit count unavailable:", error);
    return NextResponse.json({ error: "Relevé des visites indisponible" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
