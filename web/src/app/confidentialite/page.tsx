import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/states";
import { LEGAL, MISSING } from "@/lib/legal";

export const metadata: Metadata = { title: "Politique de confidentialité" };

/**
 * Description factuelle des traitements réellement effectués par la plateforme.
 * À faire relire par le conseil juridique de l'éditeur avant la mise en ligne.
 */
const DATA = [
  {
    what: "Compte : email, nom, prénom, ville, téléphone (facultatif), photo (facultative)",
    why: "Créer et gérer ton compte, t'inscrire aux tournois",
    keep: "Jusqu'à la suppression du compte",
  },
  {
    what: "Inscriptions, résultats, classement Elo",
    why: "Organiser les tournois, calculer les classements",
    keep: "Conservés de façon anonyme après suppression du compte",
  },
  {
    what: "Paiements (montant, date, statut)",
    why: "Encaissement, reversements, obligations comptables",
    keep: "Durée légale de conservation comptable",
  },
  {
    what: "Jeton de notification de l'appareil",
    why: "Notifications push (rappels de tournoi)",
    keep: "Jusqu'à la déconnexion de l'appareil ou la suppression du compte",
  },
  {
    what: "Consentement aux actualités",
    why: "Envoi des actualités et promotions, uniquement si tu l'as accepté",
    keep: "Jusqu'à ta désinscription (lien dans chaque email)",
  },
];

const PROCESSORS = [
  ["Stripe", "paiements et reversements (les données de carte ne passent pas par nos serveurs)"],
  ["Cloudflare Stream", "hébergement et diffusion des vidéos de cours"],
  ["Firebase Cloud Messaging (Google)", "envoi des notifications push"],
  ["OpenFreeMap", "fond de carte des bars partenaires"],
];

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-12 sm:py-16">
      <PageHeader
        title="Politique de confidentialité"
        description={`Responsable du traitement : ${LEGAL.company || MISSING}. Contact : ${LEGAL.email || MISSING}.`}
      />
      <section className="space-y-3">
        <h2 className="text-2xl">Données traitées</h2>
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th scope="col" className="px-3 py-2">
                  Données
                </th>
                <th scope="col" className="px-3 py-2">
                  Pourquoi
                </th>
                <th scope="col" className="px-3 py-2">
                  Combien de temps
                </th>
              </tr>
            </thead>
            <tbody>
              {DATA.map((row) => (
                <tr key={row.what} className="border-t align-top">
                  <td className="px-3 py-2">{row.what}</td>
                  <td className="px-3 py-2">{row.why}</td>
                  <td className="px-3 py-2">{row.keep}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-muted-foreground">
          Ton profil public n&apos;affiche que ton prénom et l&apos;initiale de ton nom, jamais ton
          email.
        </p>
      </section>
      <section className="space-y-3">
        <h2 className="text-2xl">Prestataires</h2>
        <ul className="list-disc space-y-1 pl-5">
          {PROCESSORS.map(([name, role]) => (
            <li key={name}>
              <strong>{name}</strong> : {role}
            </li>
          ))}
        </ul>
      </section>
      <section className="space-y-3">
        <h2 className="text-2xl">Tes droits</h2>
        <p>
          Depuis{" "}
          <Link href="/espace/profil" className="text-link underline">
            ton profil
          </Link>
          , tu peux à tout moment télécharger toutes tes données ou supprimer ton compte. Pour toute
          autre demande (rectification, opposition), écris-nous. Tu peux aussi saisir la CNIL.
        </p>
        <p>
          Cookies : uniquement des cookies techniques nécessaires à la connexion (sécurisés,
          inaccessibles aux scripts) et à la mémorisation du thème. Aucun cookie publicitaire.
        </p>
      </section>
    </div>
  );
}
