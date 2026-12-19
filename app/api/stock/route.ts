import { NextResponse } from "next/server";
import { checkStockWithErp } from "@/lib/erp";
import { parseQuote } from "@/lib/quote";
import { clientIp, rateLimit, TOO_MANY } from "@/lib/rate-limit";

/**
 * The quote form asks, while the visitor types, whether the stock covers the grade and quantity chosen:
 * `{ short: true }` shows the warning. Passed on to the ERP from here so its secret never reaches the
 * browser. Limited per visitor, so the stock can't be read by trying every quantity.
 */
export async function POST(req: Request) {
  if (!(await rateLimit(`stock:${clientIp(req.headers)}`, 30, 600))) {
    return NextResponse.json({ error: TOO_MANY }, { status: 429 });
  }
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const quote = body && typeof body === "object" ? parseQuote({ grade: body.grade, quantity: body.quantity, unit: body.unit }) : null;
  if (!quote) return NextResponse.json({ error: "Quantité invalide." }, { status: 400 });
  return NextResponse.json({ short: await checkStockWithErp(quote) }, { headers: { "cache-control": "no-store" } });
}
