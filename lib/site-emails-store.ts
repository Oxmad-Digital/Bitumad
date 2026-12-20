import "server-only";
import { db } from "./db";
import { CONFIRMATION_DEFAULT, confirmationError, type ConfirmationContent } from "./site-emails";

/** site_settings key of the edited quote confirmation; no row means the default text. */
export const CONFIRMATION_KEY = "email:devis_confirmation";

/**
 * The confirmation text to send, and whether it was edited. Any problem (no database, unreadable or
 * invalid row) falls back to the default text: the confirmation is never skipped.
 */
export async function getConfirmationContent(): Promise<{ content: ConfirmationContent; custom: boolean }> {
  const fallback = { content: CONFIRMATION_DEFAULT, custom: false };
  const sql = db();
  if (!sql) return fallback;
  try {
    const [row] = await sql`SELECT value FROM site_settings WHERE key = ${CONFIRMATION_KEY}`;
    if (!row) return fallback;
    const value = row.value as Partial<Record<keyof ConfirmationContent, unknown>>;
    const content: ConfirmationContent = {
      subject: typeof value.subject === "string" ? value.subject : "",
      // A text saved when the confirmation could speak of the stock: its {{stock}} mark is dropped (the
      // paragraph left empty is skipped when the e-mail is built). Any stock paragraph saved with it is ignored.
      body: typeof value.body === "string" ? value.body.replace(/\{\{\s*stock\s*\}\}/g, "") : "",
    };
    if (confirmationError(content)) {
      console.error("getConfirmationContent: stored text is invalid, default text used");
      return fallback;
    }
    return { content, custom: true };
  } catch (error) {
    console.error("getConfirmationContent failed:", error);
    return fallback;
  }
}
