import { CalendarCheckIcon, CoinsIcon, MapPinIcon, UsersIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/states";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Devenir bar partenaire",
  description: "Accueille des tournois d'échecs dans ton bar et attire une nouvelle clientèle.",
};

const POINTS = [
  {
    icon: UsersIcon,
    title: "Une clientèle fidèle",
    text: "Des joueurs qui reviennent chaque semaine et consomment sur place.",
  },
  {
    icon: CalendarCheckIcon,
    title: "Tu gardes la main",
    text: "Tu acceptes ou refuses chaque tournoi proposé chez toi.",
  },
  {
    icon: CoinsIcon,
    title: "Ta part des tickets",
    text: "Une part de chaque ticket vendu est reversée automatiquement par Stripe.",
  },
  {
    icon: MapPinIcon,
    title: "Visible partout",
    text: "Ta fiche sur la carte, et le calendrier de tes tournois à intégrer sur ton site.",
  },
];

export default function BecomePartnerPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-12 sm:py-16">
      <PageHeader
        title="Devenir bar partenaire"
        description="Des tournois d'échecs dans ton établissement, clés en main."
      />
      <ul className="grid gap-4 sm:grid-cols-2">
        {POINTS.map((p) => (
          <li key={p.title} className="rounded-xl surface p-5">
            <p.icon className="mb-3 size-6 text-brass" aria-hidden />
            <h2 className="mb-1.5 text-xl">{p.title}</h2>
            <p className="leading-relaxed text-muted-foreground">{p.text}</p>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3">
        <Link href="/inscription" className={buttonVariants({ size: "lg" })}>
          Créer mon compte « bar partenaire »
        </Link>
        <Link href="/espace/bar" className={buttonVariants({ size: "lg", variant: "outline" })}>
          J&apos;ai déjà un compte
        </Link>
      </div>
    </div>
  );
}
