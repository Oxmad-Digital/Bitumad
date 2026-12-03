import "server-only";
import type { db } from "./db";

/**
 * Retention periods stated in the privacy policy (app/(site)/mentions-legales). Changing one here
 * means updating the policy too.
 */
export const RETENTION = {
  /** Messages, quote and partnership requests: 3 years after they were sent (prospects). */
  inquiryYears: 3,
  /** Raw Web Vitals samples (no personal data, only kept for the performance panel). */
  vitalsMonths: 13,
} as const;

/**
 * Deletes the data whose retention period is over. Idempotent and cheap (indexed or small tables): run every
 * night inside the stats flush transaction (lib/stats-flush.ts), so it never costs a round trip of its own.
 */
export function expiredDataQueries(sql: NonNullable<ReturnType<typeof db>>) {
  return [
    sql`DELETE FROM inquiries WHERE created_at < now() - make_interval(years => ${RETENTION.inquiryYears})`,
    sql`DELETE FROM web_vitals WHERE created_at < now() - make_interval(months => ${RETENTION.vitalsMonths})`,
    // Expired rate-limit counters, so the table stays small.
    sql`DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'`,
  ];
}
