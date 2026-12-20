import { escapeText, renderMessageTemplate } from "./email-html";

/**
 * The site's automatic e-mails. Only the visitor's quote confirmation can be edited from the admin; the
 * team notifications are tables of the form's fields and stay as they are. Pure: shared with the admin
 * editor, which previews in the browser. Stored text is read by lib/site-emails-store.ts.
 */

export type ConfirmationContent = {
  subject: string;
  /** Paragraphs separated by a blank line; `{{stock}}` marks where the stock paragraph goes. */
  body: string;
  /** Added in place of `{{stock}}` only when the stock fell short of the request. */
  stockShort: string;
};

export const CONFIRMATION_DEFAULT: ConfirmationContent = {
  subject: "Votre demande de devis a bien été reçue — Bitumad",
  body: `Bonjour {{nom}},

Nous avons bien reçu votre demande de devis et elle est prise en compte : notre équipe revient vers vous sous 48 heures.

{{stock}}

Pour toute précision, il vous suffit de répondre à cet e-mail.

L'équipe Bitumad`,
  stockShort:
    "Le stock disponible ne couvre pas la quantité demandée pour le moment. Nous vous préviendrons par e-mail dès que nous aurons de nouveau du stock.",
};

export const CONFIRMATION_VARIABLES = [
  { key: "nom", label: "Nom du demandeur", example: "Rakoto Jean" },
  { key: "organisation", label: "Organisation (vide si non renseignée)", example: "Colas Madagascar" },
  { key: "quantite", label: "Quantité demandée", example: "20 fûts" },
] as const;

export type ConfirmationValues = Record<(typeof CONFIRMATION_VARIABLES)[number]["key"], string>;

export const CONFIRMATION_EXAMPLE = Object.fromEntries(CONFIRMATION_VARIABLES.map((v) => [v.key, v.example])) as ConfirmationValues;

export const CONFIRMATION_LIMITS = { subject: 200, body: 5000, stockShort: 1000 } as const;

const VARIABLE_RE = /\{\{\s*([a-zA-Z_]+)\s*\}\}/g;

/** Text with its variables replaced; literal text and values both go through `escape`. */
function fill(text: string, values: Record<string, string>, escape: (s: string) => string) {
  let out = "";
  let last = 0;
  for (const match of text.matchAll(VARIABLE_RE)) {
    out += escape(text.slice(last, match.index)) + (values[match[1]] ?? "");
    last = match.index + match[0].length;
  }
  return out + escape(text.slice(last));
}

function variablesIn(text: string) {
  return [...text.matchAll(VARIABLE_RE)].map((m) => m[1]);
}

/** Why the content can't be saved, or null. */
export function confirmationError(content: ConfirmationContent): string | null {
  if (!content.subject.trim()) return "L'objet est obligatoire.";
  if (!content.body.trim()) return "Le texte est obligatoire.";
  if (content.subject.length > CONFIRMATION_LIMITS.subject) return `Objet : ${CONFIRMATION_LIMITS.subject} caractères maximum.`;
  if (content.body.length > CONFIRMATION_LIMITS.body) return `Texte : ${CONFIRMATION_LIMITS.body} caractères maximum.`;
  if (content.stockShort.length > CONFIRMATION_LIMITS.stockShort) return `Paragraphe stock : ${CONFIRMATION_LIMITS.stockShort} caractères maximum.`;

  const known: string[] = CONFIRMATION_VARIABLES.map((v) => v.key);
  const unknown = [
    ...variablesIn(content.subject),
    ...variablesIn(content.stockShort),
    ...variablesIn(content.body).filter((v) => v !== "stock"),
  ].filter((v) => !known.includes(v));
  if (unknown.length > 0) return `Variable inconnue : {{${unknown[0]}}}. Disponibles : ${known.map((k) => `{{${k}}}`).join(", ")}.`;

  const stockMarks = variablesIn(content.body).filter((v) => v === "stock").length;
  if (stockMarks > 1) return "{{stock}} ne peut apparaître qu'une fois dans le texte.";
  if (content.stockShort.trim() && stockMarks === 0) {
    return "Ajoutez {{stock}} dans le texte, à l'endroit où le paragraphe sur le stock doit apparaître, ou videz ce paragraphe.";
  }
  return null;
}

/** The confirmation as sent: plain-text subject, HTML body. */
export function renderConfirmation(content: ConfirmationContent, values: ConfirmationValues, stockShort: boolean) {
  const html = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, escapeText(v.trim())]));
  const stock = stockShort ? fill(content.stockShort.trim(), html, escapeText) : "";
  const paragraphs = content.body
    .trim()
    .split(/\r?\n\s*\r?\n/)
    .map((p) => fill(p.trim(), { ...html, stock }, escapeText))
    .filter((p) => p.replace(/<br\/>/g, "").trim() !== "");
  const plain = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.trim()]));
  return {
    subject: fill(content.subject, plain, (s) => s).replace(/\s+/g, " ").trim(),
    html: renderMessageTemplate("Demande de devis reçue", "Confirmation", paragraphs),
  };
}

/** The team notifications, listed in the admin but not editable. */
export const TEAM_NOTIFICATIONS = [
  { title: "Nouvelle demande de devis", trigger: "Formulaire de devis (accueil)", subject: "Demande de devis — {nom} ({organisation})" },
  { title: "Nouveau message de contact", trigger: "Formulaire de contact", subject: "Message — {sujet} ({nom})" },
  { title: "Nouvelle proposition de partenariat", trigger: "Formulaire de partenariat", subject: "Proposition de partenariat — {organisation}" },
] as const;
