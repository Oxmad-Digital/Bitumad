import { after, NextResponse } from "next/server";
import { countEmailSent, saveInquiry, type NewInquiry } from "@/lib/db";
import { checkStockWithErp, forwardToErp, syncPendingToErp } from "@/lib/erp";
import { parseQuote } from "@/lib/quote";
import { clientIp, rateLimit, TOO_MANY } from "@/lib/rate-limit";
import { EMAIL_RE } from "@/lib/site";
import { renderEmailTemplate, renderRow } from "@/lib/email-html";
import { renderConfirmation } from "@/lib/site-emails";
import { getConfirmationContent } from "@/lib/site-emails-store";

const CONTACT_EMAIL = "info@bitumad.mg";

type PlunkSendResult = {
  success?: boolean;
  data?: { emails?: { status: string }[] };
};

/** Queues one email with Plunk; true once Plunk has it. Never throws. */
async function sendWithPlunk(input: { to: string; reply?: string; subject: string; html: string }): Promise<boolean> {
  try {
    const apiKey = process.env.PLUNK_SECRET_KEY;
    if (!apiKey) throw new Error("PLUNK_SECRET_KEY is not set");

    const response = await fetch("https://next-api.useplunk.com/v1/send", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: { name: "Bitumad", email: CONTACT_EMAIL },
        to: input.to,
        ...(input.reply ? { reply: input.reply } : {}),
        // A subject is plain text, so use a fullwidth brace to break Liquid delimiters.
        subject: input.subject.replace(/[\r\n]+/g, " ").replace(/\{(?=[{%])/g, "｛"),
        body: input.html,
      }),
      signal: AbortSignal.timeout(8000),
    });
    const result: PlunkSendResult | null = response.ok ? await response.json().catch(() => null) : null;
    const queued = result?.success === true && result.data?.emails?.[0]?.status === "queued";
    if (!queued) {
      console.error("contact email failed: Plunk did not queue the email", {
        status: response.status,
        requestId: response.headers.get("x-request-id"),
      });
    }
    return queued;
  } catch (error) {
    console.error("contact email failed:", error);
    return false;
  }
}

/** Trimmed string field, capped so a forged request can't store megabytes. */
function field(body: Record<string, unknown>, key: string, max = 300) {
  const value = body[key];
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export async function POST(req: Request) {
  if (!(await rateLimit(`contact:${clientIp(req.headers)}`, 5, 600))) {
    return NextResponse.json({ error: TOO_MANY }, { status: 429 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  const type = body.type;
  const nom = field(body, "nom");
  const email = field(body, "email");
  const message = field(body, "message", 5000);

  if (!nom || !EMAIL_RE.test(email)) {
    return NextResponse.json({ error: "Nom et email valide requis." }, { status: 400 });
  }

  let subject = "";
  let html = "";
  let inquiry: NewInquiry;

  // A devis: did the stock cover the quantity when it was sent? (null: couldn't tell, nothing is said.)
  let stockShort: boolean | null = null;

  if (type === "devis") {
    const org = field(body, "org");
    const tel = field(body, "tel", 40);
    const typeProjet = field(body, "typeProjet");
    const region = field(body, "region", 100);
    // Grade and quantity checked here, not trusted from the browser: the ERP compares them with its stock.
    const quote = parseQuote({ grade: body.grade, quantity: body.quantiteNombre, unit: body.quantiteUnite });
    if (!quote) {
      return NextResponse.json({ error: "Quantité invalide : indiquez un nombre de tonnes ou de fûts." }, { status: 400 });
    }
    const quantite = `${quote.quantity.toLocaleString("fr-FR")} ${quote.unit === "futs" ? "fûts" : "tonnes"}`;
    stockShort = await checkStockWithErp(quote);
    subject = `Demande de devis — ${nom}${org ? ` (${org})` : ""}`;
    html = renderEmailTemplate(
      "Nouvelle demande de devis",
      "Formulaire devis",
      renderRow("Nom", nom) +
        renderRow("Organisation", org) +
        renderRow("Téléphone", tel) +
        renderRow("Email", email) +
        renderRow("Type de projet", typeProjet) +
        renderRow("Quantité estimée", quantite) +
        renderRow("Région de livraison", region) +
        (stockShort === true ? renderRow("Stock", "Insuffisant à la demande : le client attend un e-mail au retour du stock (à envoyer depuis l'ERP).") : "") +
        renderRow("Détails du chantier", message)
    );
    inquiry = {
      kind: "devis",
      name: nom,
      email,
      phone: tel,
      organisation: org,
      subject: typeProjet,
      message,
      details: {
        typeProjet,
        quantite,
        region,
        grade: quote.grade,
        quantiteNombre: String(quote.quantity),
        quantiteUnite: quote.unit,
        ...(stockShort === null ? {} : { stockInsuffisant: stockShort ? "oui" : "non" }),
      },
    };
  } else if (type === "message") {
    const sujet = field(body, "sujet");
    if (!message) return NextResponse.json({ error: "Message requis." }, { status: 400 });
    subject = `Message — ${sujet || "Sans sujet"} (${nom})`;
    html = renderEmailTemplate(
      "Nouveau message de contact",
      "Formulaire contact",
      renderRow("Nom", nom) +
        renderRow("Email", email) +
        renderRow("Sujet", sujet) +
        renderRow("Message", message)
    );
    inquiry = { kind: "message", name: nom, email, phone: null, organisation: null, subject: sujet, message, details: {} };
  } else if (type === "partenariat") {
    const poste = field(body, "poste");
    const org = field(body, "org");
    const naturePartenariat = field(body, "naturePartenariat");
    subject = `Proposition de partenariat — ${org || nom}`;
    html = renderEmailTemplate(
      "Nouvelle proposition de partenariat",
      "Formulaire partenariat",
      renderRow("Nom", nom) +
        renderRow("Poste", poste) +
        renderRow("Organisation", org) +
        renderRow("Email", email) +
        renderRow("Nature du partenariat", naturePartenariat) +
        renderRow("Proposition", message)
    );
    inquiry = { kind: "partenariat", name: nom, email, phone: null, organisation: org, subject: naturePartenariat, message, details: { poste, naturePartenariat } };
  } else {
    return NextResponse.json({ error: "Type invalide" }, { status: 400 });
  }

  // Stored for the admin, then emailed: the request is lost only if both fail.
  const receivedAt = new Date();
  const savedId = await saveInquiry(inquiry);
  const saved = savedId !== null;
  // Then into the ERP's "Demandes du site" queue, once the visitor has their answer -- along with any
  // earlier request the ERP couldn't take at the time.
  const forwarded = inquiry;
  after(async () => {
    await forwardToErp(savedId, forwarded, receivedAt);
    await syncPendingToErp();
  });
  const emailed = await sendWithPlunk({ to: CONTACT_EMAIL, reply: email, subject, html });
  // The visitor's confirmation, for a devis: received, and -- when the stock fell short -- that we will
  // write once it is back. That second e-mail is sent by hand from the ERP, never on its own.
  // Its text is edited in the admin (E-mails); the default text is used when none is saved.
  if (inquiry.kind === "devis" && (saved || emailed)) {
    const values = { nom, organisation: inquiry.organisation ?? "", quantite: inquiry.details.quantite ?? "" };
    const confirmationStockShort = stockShort === true;
    after(async () => {
      const { content } = await getConfirmationContent();
      const visitorEmail = renderConfirmation(content, values, confirmationStockShort);
      if (await sendWithPlunk({ to: email, reply: CONTACT_EMAIL, ...visitorEmail })) await countEmailSent();
    });
  }
  // Monthly count read by the ERP (Plunk cost), after the response.
  if (emailed) after(countEmailSent);

  if (!saved && !emailed) {
    return NextResponse.json({ error: "Erreur envoi email" }, { status: 500 });
  }
  return NextResponse.json({ success: true, stockShort: stockShort === true });
}
