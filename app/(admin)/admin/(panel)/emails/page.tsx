import Link from "next/link";
import { requireAdmin } from "@/lib/admin-auth";
import { TEAM_NOTIFICATIONS } from "@/lib/site-emails";
import { getConfirmationContent } from "@/lib/site-emails-store";

export default async function EmailsPage() {
  await requireAdmin();
  const { content, custom } = await getConfirmationContent();

  return (
    <>
      <div className="adm-title-row">
        <h1>E-mails automatiques</h1>
      </div>
      <p className="adm-status-hint">
        Les e-mails envoyés par le site quand un formulaire est rempli. L&apos;historique, les envois manuels et le retour du stock se
        gèrent dans l&apos;ERP.
      </p>

      <section className="adm-section">
        <h2>Au visiteur</h2>
        <ul className="adm-list">
          <li>
            <Link href="/admin/emails/confirmation-devis" className="adm-card adm-item">
              <div className="adm-item-head">
                <div>
                  <p className="adm-item-title">Confirmation de demande de devis</p>
                  <p className="adm-item-meta">Envoyé au demandeur après chaque demande de devis · Objet : {content.subject}</p>
                </div>
                <div className="adm-item-side">
                  {custom ? <span className="adm-pill adm-pill-accent">Modifié</span> : <span className="adm-pill">Texte d&apos;origine</span>}
                  <span className="adm-btn">Modifier</span>
                </div>
              </div>
            </Link>
          </li>
        </ul>
      </section>

      <section className="adm-section">
        <h2>À l&apos;équipe (info@bitumad.mg)</h2>
        <ul className="adm-list">
          {TEAM_NOTIFICATIONS.map((n) => (
            <li key={n.title} className="adm-card adm-item">
              <div className="adm-item-head">
                <div>
                  <p className="adm-item-title">{n.title}</p>
                  <p className="adm-item-meta">{n.trigger} · Objet : {n.subject}</p>
                </div>
                <div className="adm-item-side">
                  <span className="adm-pill">Non modifiable</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
        <p className="adm-footnote">
          Ces notifications reprennent les champs du formulaire, et la réponse part directement vers l&apos;adresse du demandeur.
        </p>
      </section>
    </>
  );
}
