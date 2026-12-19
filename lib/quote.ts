/**
 * The quote form's grade and quantity, checked the same way in the browser and on the server, and in the
 * ERP (lib/demandes-site/stock.ts there): a known grade, a positive finite number, tonnes or fûts.
 */

export const GRADES = ["6070", "3550", "both"] as const;
export type Grade = (typeof GRADES)[number];

export const UNITS = ["tonnes", "futs"] as const;
export type Unit = (typeof UNITS)[number];

/** Past this the number is a typo, not an order. */
export const MAX_QUANTITY = 100_000;

export type QuoteQuantity = { grade: Grade; quantity: number; unit: Unit };

/** The quantity as typed ("20", "12,5"), or null when it isn't one. */
export function parseQuantity(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) && raw > 0 && raw <= MAX_QUANTITY ? raw : null;
  if (typeof raw !== "string") return null;
  const text = raw.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const n = Number(text);
  return n > 0 && n <= MAX_QUANTITY ? n : null;
}

export function parseQuote(input: { grade: unknown; quantity: unknown; unit: unknown }): QuoteQuantity | null {
  const grade = GRADES.find((g) => g === input.grade);
  const unit = UNITS.find((u) => u === input.unit);
  const quantity = parseQuantity(input.quantity);
  return grade && unit && quantity !== null ? { grade, quantity, unit } : null;
}
