import "server-only";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

let client: NeonQueryFunction<false, false> | null = null;

/** Neon SQL client (HTTP, one query per call). Null when DATABASE_URL is missing, so forms keep working by email alone. */
export function db() {
  if (!process.env.DATABASE_URL) return null;
  client ??= neon(process.env.DATABASE_URL);
  return client;
}

export type InquiryKind = "devis" | "message" | "partenariat";
export type InquiryStatus = "new" | "read" | "in_progress" | "quoted" | "won" | "lost" | "archived";

export type Inquiry = {
  id: string;
  created_at: Date;
  updated_at: Date;
  kind: InquiryKind;
  name: string;
  email: string;
  phone: string | null;
  organisation: string | null;
  subject: string | null;
  message: string;
  details: Record<string, string>;
  status: InquiryStatus;
  note: string | null;
};

export type NewInquiry = Pick<Inquiry, "kind" | "name" | "email" | "phone" | "organisation" | "subject" | "message" | "details">;

/** Stores a form submission and returns its id; never throws, so a database outage doesn't block the email. */
export async function saveInquiry(i: NewInquiry): Promise<string | null> {
  const sql = db();
  if (!sql) return null;
  try {
    const rows = await sql`INSERT INTO inquiries (kind, name, email, phone, organisation, subject, message, details)
      VALUES (${i.kind}, ${i.name}, ${i.email}, ${i.phone || null}, ${i.organisation || null}, ${i.subject || null},
        ${i.message}, ${JSON.stringify(i.details)}::jsonb)
      RETURNING id`;
    return String(rows[0].id);
  } catch (error) {
    console.error("saveInquiry failed:", error);
    return null;
  }
}

/** Counts one email accepted by Plunk in the current Madagascar month; never throws. */
export async function countEmailSent(): Promise<void> {
  const sql = db();
  if (!sql) return;
  try {
    await sql`INSERT INTO email_usage (month, emails)
      VALUES (to_char(now() AT TIME ZONE 'Indian/Antananarivo', 'YYYY-MM'), 1)
      ON CONFLICT (month) DO UPDATE SET emails = email_usage.emails + 1`;
  } catch (error) {
    console.error("countEmailSent failed:", error);
  }
}

/** Emails accepted by Plunk in month "AAAA-MM"; throws when the database is unavailable. */
export async function emailsSent(month: string): Promise<number> {
  const sql = db();
  if (!sql) throw new Error("DATABASE_URL is not set");
  const rows = await sql`SELECT emails FROM email_usage WHERE month = ${month}`;
  return rows.length ? Number(rows[0].emails) : 0;
}
