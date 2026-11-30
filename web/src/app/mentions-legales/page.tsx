import type { Metadata } from "next";

import { PageHeader } from "@/components/states";
import { LEGAL, MISSING } from "@/lib/legal";

export const metadata: Metadata = { title: "Mentions légales" };

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1 border-t py-3 sm:grid-cols-[220px_1fr]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={value ? undefined : "text-destructive"}>{value || MISSING}</dd>
    </div>
  );
}

export default function LegalNoticePage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
      <PageHeader title="Mentions légales" />
      <dl>
        <Row label="Éditeur" value={LEGAL.company} />
        <Row label="Adresse" value={LEGAL.address} />
        <Row label="SIRET" value={LEGAL.siret} />
        <Row label="Directeur de la publication" value={LEGAL.director} />
        <Row label="Contact" value={LEGAL.email} />
        <Row label="Hébergeur" value={LEGAL.host} />
        <Row label="Médiateur de la consommation" value={LEGAL.mediator} />
        <Row
          label="Paiements"
          value="Stripe Payments Europe Ltd. — les données de carte ne transitent jamais par nos serveurs."
        />
      </dl>
    </div>
  );
}
