This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Espace admin (`/admin`)

Repris de l'admin Oxmad Digital : statistiques d'audience sans cookie, demandes de devis, messages
(contact + partenariats) et comptes admin (email + mot de passe).

Mise en place (une fois) :

1. Créer une base Neon dédiée à Bitumad et copier `.env.example` en `.env.local` (`DATABASE_URL`,
   `ADMIN_SESSION_SECRET` de 32+ caractères, `PLUNK_SECRET_KEY`). Mêmes variables sur Vercel.
   Le domaine `bitumad.mg` doit être vérifié dans le projet Plunk pour envoyer depuis `info@bitumad.mg`.
2. `npm run db:setup` : crée les tables (`db/schema.sql`, idempotent).
3. `npm run admin:create -- prenom@bitumad.mg "Prénom Nom"` : crée un compte (mot de passe affiché).

La même commande réinitialise le mot de passe d'un compte existant (mot de passe oublié). Les autres
comptes se créent ensuite depuis la page Comptes de l'admin.

Chaque formulaire (`/api/contact`) est enregistré en base puis envoyé par email : une demande n'est
perdue que si les deux échouent. La tâche nocturne des statistiques supprime les demandes de plus de 3 ans,
selon la durée annoncée dans les mentions légales.

Chaque demande est aussi transmise à l'ERP (file « Demandes du site ») quand `ERP_INBOUND_URL` et
`ERP_INBOUND_SECRET` sont définies (`lib/erp.ts`). Une demande que l'ERP n'a pas confirmée est renvoyée
après le formulaire suivant, à l'ouverture de l'admin (qui le signale)
et chaque jour par la tâche planifiée `/api/cron/erp-sync` (`vercel.json`, `CRON_SECRET`), pendant 7 jours.

### Statistiques d'audience

Le navigateur regroupe les pages vues, les durées et les Web Vitals (`components/analytics-events.ts`).
`/api/track` écrit chaque lot dans un tampon **Upstash Redis** (`lib/stats-buffer.ts`), limitation de débit
comprise, en un seul aller-retour : aucune requête Neon pendant les visites. La tâche planifiée `stats-flush`
(`vercel.json`, Vercel Schedules, chaque nuit à 00 h 05 heure de Madagascar) écrit chaque journée terminée
dans les agrégats quotidiens, avec la purge des données expirées, en une seule transaction Neon
(`lib/stats-flush.ts`), puis vide ces journées du tampon. Le tableau de bord lit en direct les journées pas
encore versées dans le tampon : les statistiques du jour sont à jour.

1. Connecter une base **Upstash Redis** (Marketplace Vercel, région Francfort) au projet : l'intégration pose
   `KV_REST_API_URL` et `KV_REST_API_TOKEN` (ou `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`).
   Les clés sont préfixées `bitumad:stats:`. Sans ces variables, les visites sont ignorées.
2. Appliquer `npm run db:setup` à la base de production avant le déploiement.

Transition (décembre 2026) : l'ancien tampon R2 est vidé dans Redis au premier passage de `stats-flush`
(`lib/stats-legacy-r2.ts`). Ensuite, supprimer ce fichier, son appel, les variables `R2_*` et `@aws-sdk/client-s3`.

L'ERP lit chaque nuit `/api/oxmad/usage?month=AAAA-MM`, calculé en direct (agrégats Neon et tampon Redis). Le relevé
additionne les visiteurs uniques de chaque journée du mois, et renvoie `emails` : les e-mails acceptés
par Plunk dans le mois (compteur de la table `email_usage`, sans destinataire). La route exige
`Authorization: Bearer $OXMAD_USAGE_TOKEN` (jeton copié depuis l'ERP) et répond 401 sans lui.
