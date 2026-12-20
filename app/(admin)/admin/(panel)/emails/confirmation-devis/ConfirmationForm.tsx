"use client";

import { useActionState, useState, useTransition } from "react";
import { keepValuesOnSubmit } from "@/components/admin/submit";
import {
  CONFIRMATION_DEFAULT,
  CONFIRMATION_EXAMPLE,
  CONFIRMATION_LIMITS,
  CONFIRMATION_VARIABLES,
  confirmationError,
  renderConfirmation,
  type ConfirmationContent,
} from "@/lib/site-emails";
import { resetConfirmationEmail, saveConfirmationEmail } from "../../../actions";

export default function ConfirmationForm({ initial, custom }: { initial: ConfirmationContent; custom: boolean }) {
  const [state, action, pending] = useActionState(saveConfirmationEmail, {});
  const [content, setContent] = useState(initial);
  const [previewStockShort, setPreviewStockShort] = useState(false);
  const [resetting, startReset] = useTransition();

  const set = (field: keyof ConfirmationContent) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setContent((c) => ({ ...c, [field]: e.target.value }));
  const problem = confirmationError(content);
  const preview = renderConfirmation(content, CONFIRMATION_EXAMPLE, previewStockShort);

  const reset = () => {
    if (!confirm("Remplacer le texte actuel par le texte d'origine ?")) return;
    setContent(CONFIRMATION_DEFAULT);
    startReset(() => resetConfirmationEmail());
  };

  return (
    <div className="adm-grid adm-grid-2 adm-email-editor">
      <section className="adm-card">
        <h2>Contenu</h2>
        <form action={action} onSubmit={keepValuesOnSubmit(action)} className="adm-form">
          <label htmlFor="email-subject">Objet</label>
          <input id="email-subject" name="subject" value={content.subject} onChange={set("subject")} maxLength={CONFIRMATION_LIMITS.subject} required />

          <label htmlFor="email-body">Texte</label>
          <textarea id="email-body" name="body" value={content.body} onChange={set("body")} maxLength={CONFIRMATION_LIMITS.body} rows={14} required />
          <p className="adm-muted adm-field-hint">Une ligne vide sépare deux paragraphes. {"{{stock}}"} marque la place du paragraphe ci-dessous.</p>

          <label htmlFor="email-stock">Paragraphe si le stock ne couvre pas la demande</label>
          <textarea id="email-stock" name="stockShort" value={content.stockShort} onChange={set("stockShort")} maxLength={CONFIRMATION_LIMITS.stockShort} rows={4} />
          <p className="adm-muted adm-field-hint">Ajouté seulement quand le stock manque. Laissez vide pour ne rien dire.</p>

          <div className="adm-email-vars">
            <p className="adm-muted">Variables disponibles :</p>
            <ul>
              {CONFIRMATION_VARIABLES.map((v) => (
                <li key={v.key}><code>{`{{${v.key}}}`}</code> {v.label}</li>
              ))}
            </ul>
          </div>

          {state.error ? <p className="adm-error" role="alert">{state.error}</p>
            : problem ? <p className="adm-error" role="status">{problem}</p>
            : state.ok ? <p className="adm-ok" role="status">{state.ok}</p>
            : null}
          <div className="adm-email-actions">
            <button type="submit" className="adm-btn adm-btn-primary" disabled={pending || resetting || problem !== null}>Enregistrer</button>
            {custom && (
              <button type="button" className="adm-btn adm-btn-ghost" onClick={reset} disabled={pending || resetting}>Revenir au texte d&apos;origine</button>
            )}
          </div>
        </form>
      </section>

      <section className="adm-card">
        <div className="adm-section-head">
          <h2>Aperçu</h2>
          <label className="adm-check">
            <input type="checkbox" checked={previewStockShort} onChange={(e) => setPreviewStockShort(e.target.checked)} />
            <span>Stock insuffisant</span>
          </label>
        </div>
        <p className="adm-item-meta">Objet : {preview.subject}</p>
        <iframe className="adm-email-preview" title="Aperçu de l'e-mail" sandbox="" srcDoc={preview.html} />
        <p className="adm-footnote">Aperçu avec des valeurs d&apos;exemple.</p>
      </section>
    </div>
  );
}
