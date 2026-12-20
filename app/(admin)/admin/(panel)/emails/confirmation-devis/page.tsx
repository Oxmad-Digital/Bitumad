import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { requireAdmin } from "@/lib/admin-auth";
import { getConfirmationContent } from "@/lib/site-emails-store";
import ConfirmationForm from "./ConfirmationForm";

export default async function ConfirmationEmailPage() {
  await requireAdmin();
  const { content, custom } = await getConfirmationContent();

  return (
    <>
      <p className="adm-back">
        <Link href="/admin/emails" className="adm-link adm-back-link">
          <ChevronLeft size={16} aria-hidden="true" />
          E-mails automatiques
        </Link>
      </p>
      <div className="adm-title-row">
        <h1>
          Confirmation de demande de devis
          {custom ? <span className="adm-pill adm-pill-accent">Modifié</span> : <span className="adm-pill">Texte d&apos;origine</span>}
        </h1>
      </div>
      <p className="adm-status-hint">
        Envoyé automatiquement au demandeur après chaque demande de devis. Sa réponse arrive sur info@bitumad.mg.
      </p>
      <ConfirmationForm initial={content} custom={custom} />
    </>
  );
}
