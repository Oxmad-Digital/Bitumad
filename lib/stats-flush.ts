import "server-only";
import { rollupQuery, vitalsQuery } from "./analytics-queries";
import { db } from "./db";
import { expiredDataQueries } from "./retention";
import { clearBuffer, readBuffer, statsDay } from "./stats-buffer";
import { moveLegacyR2 } from "./stats-legacy-r2";

export type FlushResult = { days: string[]; views: number; vitals: number };

/**
 * Nightly job: every finished day of the Redis buffer goes into Neon, together with the retention purge, in a
 * single transaction (one HTTP round trip), then leaves the buffer. Safe to rerun: a day's aggregates are
 * replaced, vitals upserted, and a failed run leaves the buffer as it was for the next night.
 */
export async function flushStats(): Promise<FlushResult> {
  const sql = db();
  if (!sql) throw new Error("DATABASE_URL is not configured");
  const today = statsDay();
  // Transition: batches left in the former R2 buffer join the Redis buffer first (lib/stats-legacy-r2.ts).
  await moveLegacyR2(today);
  const buffer = await readBuffer((day) => day < today);

  await sql.transaction([
    rollupQuery(sql, buffer.views),
    vitalsQuery(sql, buffer.vitals),
    ...expiredDataQueries(sql),
  ]);
  await clearBuffer(buffer.days);
  return { days: buffer.days, views: buffer.views.length, vitals: buffer.vitals.length };
}
