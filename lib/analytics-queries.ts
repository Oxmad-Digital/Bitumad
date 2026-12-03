import "server-only";
import type { db } from "./db";
import { TIMEZONE } from "./site";
import type { ViewRow, VitalRow } from "./stats-buffer";

type Sql = NonNullable<ReturnType<typeof db>>;

/** Starts a session after 30 minutes of inactivity and skips views without engagement instrumentation. */
export function sessionTotals(sql: Sql, rows: ReturnType<Sql>) {
  return sql`(SELECT day, count(*) AS sessions, sum(seconds) AS duration FROM (
      SELECT day, visitor, session, sum(duration) AS seconds FROM (
        SELECT day, visitor, duration, sum(starts) OVER (PARTITION BY day, visitor ORDER BY created_at) AS session FROM (
          SELECT day, visitor, created_at, duration,
            CASE WHEN created_at - lag(created_at + make_interval(secs => coalesce(duration, 0)))
              OVER (PARTITION BY day, visitor ORDER BY created_at) <= interval '30 minutes' THEN 0 ELSE 1 END AS starts
          FROM ${rows} r
        ) flagged
      ) numbered
      GROUP BY 1, 2, 3 HAVING count(duration) > 0
    ) sessions GROUP BY day)`;
}

/** Buffered views (lib/stats-buffer.ts) as a table shaped like page_views. */
export function bufferedViews(sql: Sql, views: ViewRow[]) {
  return sql`(SELECT * FROM json_to_recordset(${JSON.stringify(views)}::json) AS b(created_at timestamptz, path text,
    referrer text, utm_source text, visitor text, country text, device text, browser text, duration integer))`;
}

/**
 * Moves finished days into the daily aggregates, in one atomic statement: the buffered views of those days,
 * plus any row left in page_views (beacons written before the Redis buffer). Each day is flushed whole,
 * so its aggregates are replaced rather than added to: running it twice for a day doesn't double it.
 */
export function rollupQuery(sql: Sql, views: ViewRow[]) {
  return sql`WITH legacy AS (
      DELETE FROM page_views
      WHERE created_at < date_trunc('day', now() AT TIME ZONE ${TIMEZONE}) AT TIME ZONE ${TIMEZONE}
      RETURNING created_at, path, referrer, utm_source, visitor, country, device, browser, duration
    ), moved AS (
      SELECT (created_at AT TIME ZONE ${TIMEZONE})::date AS day, path, coalesce(utm_source, referrer, '') AS source,
        visitor, coalesce(country, '') AS country, coalesce(device, '') AS device, coalesce(browser, '') AS browser,
        created_at, duration
      FROM (SELECT * FROM legacy UNION ALL SELECT * FROM ${bufferedViews(sql, views)} b) r
    ), pages AS (
      INSERT INTO page_views_daily (day, path, source, views)
      SELECT day, path, source, count(*) FROM moved GROUP BY 1, 2, 3
      ON CONFLICT (day, path, source) DO UPDATE SET views = EXCLUDED.views
    ), visitors AS (
      INSERT INTO visitors_daily (day, country, device, browser, visitors)
      SELECT day, country, device, browser, count(DISTINCT visitor) FROM moved GROUP BY 1, 2, 3, 4
      ON CONFLICT (day, country, device, browser) DO UPDATE SET visitors = EXCLUDED.visitors
    )
    INSERT INTO sessions_daily (day, sessions, duration)
    SELECT day, sessions, duration FROM ${sessionTotals(sql, sql`moved`)} s
    ON CONFLICT (day) DO UPDATE SET sessions = EXCLUDED.sessions, duration = EXCLUDED.duration`;
}

/** Buffered Core Web Vitals upserted by metric id. */
export function vitalsQuery(sql: Sql, vitals: VitalRow[]) {
  return sql`INSERT INTO web_vitals (metric_id, created_at, path, name, value, rating, navigation_type, device)
    SELECT * FROM json_to_recordset(${JSON.stringify(vitals)}::json) AS v(metric_id text, created_at timestamptz,
      path text, name varchar(3), value double precision, rating varchar(20), navigation_type varchar(32), device text)
    ON CONFLICT (metric_id) DO UPDATE SET value = EXCLUDED.value, rating = EXCLUDED.rating`;
}
