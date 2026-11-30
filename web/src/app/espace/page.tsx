"use client";

import {
  CrownIcon,
  GraduationCapIcon,
  StoreIcon,
  TicketIcon,
  TrophyIcon,
  UserIcon,
} from "lucide-react";
import Link from "next/link";

import { ErrorState, LoadingState, PageHeader } from "@/components/states";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useMe } from "@/hooks/use-me";
import type { Role } from "@/lib/types";

type Tile = {
  href: string;
  title: string;
  description: string;
  icon: typeof UserIcon;
  roles?: Role[];
};

const TILES: Tile[] = [
  {
    href: "/espace/joueur",
    title: "Mes tournois et tickets",
    description: "Inscriptions, solde de tickets, abonnement, statistiques Elo.",
    icon: TicketIcon,
  },
  {
    href: "/espace/bar",
    title: "Mon bar",
    description: "Tournois accueillis, validations, revenus, factures, Stripe.",
    icon: StoreIcon,
    roles: ["venue_owner", "admin"],
  },
  {
    href: "/espace/organisateur",
    title: "Organisation",
    description: "Créer un tournoi, lancer les rondes, saisir les résultats.",
    icon: TrophyIcon,
    roles: ["organizer", "venue_owner", "admin"],
  },
  {
    href: "/espace/formateur",
    title: "Mes cours",
    description: "Créer des cours, suivre les ventes.",
    icon: GraduationCapIcon,
    roles: ["coach", "admin"],
  },
  {
    href: "/espace/fidelite",
    title: "Parrainage et badges",
    description: "Ton code parrain, tes badges, ta carte joueur.",
    icon: CrownIcon,
  },
  {
    href: "/espace/profil",
    title: "Mon profil",
    description: "Coordonnées, mot de passe, mes données (RGPD).",
    icon: UserIcon,
  },
];

export default function SpacePage() {
  const { data: me, isPending, error, refetch } = useMe();
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
      {isPending ? (
        <LoadingState rows={4} />
      ) : error || !me ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : (
        <>
          <PageHeader
            title={`Bonjour ${me.first_name || ""}`.trim()}
            description="Tout ce qui concerne tes tournois, ton bar ou tes cours."
          />
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {TILES.filter((t) => !t.roles || t.roles.includes(me.role)).map((tile) => (
              <li key={tile.href}>
                <Link href={tile.href} className="group block h-full rounded-xl">
                  <Card className="h-full transition-[transform,box-shadow] duration-200 group-hover:-translate-y-0.5 group-hover:shadow-(--shadow-lift) group-hover:ring-brass/60 motion-reduce:group-hover:translate-y-0">
                    <CardHeader>
                      <tile.icon className="size-6 text-brass" aria-hidden />
                      <CardTitle className="font-heading text-lg">{tile.title}</CardTitle>
                      <CardDescription>{tile.description}</CardDescription>
                    </CardHeader>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
