import type { Metadata } from "next";

import { PageHeader } from "@/components/states";

import { Pricing } from "./pricing";

export const metadata: Metadata = {
  title: "Tarifs : abonnements et packs de tickets",
  description:
    "Abonnement 1 ou 3 mois avec 4 tournois inclus par mois, ou packs de 10 et 20 tickets.",
};

export default function PricingPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:py-16">
      <PageHeader
        title="Tarifs"
        description="Joue au ticket, en pack ou avec un abonnement : paiement sécurisé par Stripe."
      />
      {/* Prérendu avec les titres et des emplacements à la taille des cartes : pas de saut */}
      <Pricing />
    </div>
  );
}
