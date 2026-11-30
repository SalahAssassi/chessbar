import { CalendarIcon, CrownIcon, MapPinIcon, TrophyIcon, UsersIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState, LoadingState, PageHeader } from "@/components/states";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Paginated } from "@/lib/api";
import { formatDateTime, plural } from "@/lib/format";
import { publicApi } from "@/lib/server/public-api";
import type { SeasonFinal } from "@/lib/types";

export const metadata: Metadata = {
  title: "Championnats et Tournoi des Légendes",
  description:
    "À la fin de chaque saison, le top 12 de chaque ville dispute son championnat et les champions de bar s'affrontent dans le Tournoi des Légendes.",
};

export default function ChampionshipsPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:py-16">
      <PageHeader
        title="Phases finales"
        description="À la fin de chaque saison, les 12 meilleurs Elo de chaque ville disputent leur championnat. Les champions de bar s'affrontent dans le Tournoi des Légendes : le vainqueur devient Joueur légendaire et joue gratuitement les Légendes suivantes."
      />
      <Suspense fallback={<LoadingState label="Chargement des phases finales" />}>
        <FinalsList />
      </Suspense>
    </div>
  );
}

async function FinalsList() {
  const page = await publicApi<Paginated<SeasonFinal>>("championships/finals/");
  const finals = page?.results ?? [];
  if (finals.length === 0) {
    return (
      <EmptyState
        title="Aucune phase finale pour l'instant"
        description="Les championnats sont annoncés à la fin de chaque saison. Joue des tournois pour grimper au classement de ta ville !"
        action={
          <Link
            href="/classements"
            className="text-link underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center"
          >
            Voir les classements
          </Link>
        }
      />
    );
  }

  const seasons = new Map<string, SeasonFinal[]>();
  for (const final of finals) {
    seasons.set(final.season_name, [...(seasons.get(final.season_name) ?? []), final]);
  }

  return (
    <div className="space-y-10">
      {[...seasons].map(([season, items]) => (
        <section key={season} aria-labelledby={`saison-${items[0].season}`} className="space-y-4">
          <h2 id={`saison-${items[0].season}`} className="text-2xl">
            {season}
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2">
            {items.map((final) => (
              <li key={final.id}>
                <FinalCard final={final} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function FinalCard({ final }: { final: SeasonFinal }) {
  const Icon = final.kind === "legends" ? CrownIcon : TrophyIcon;
  return (
    <Card className="h-full">
      <CardHeader>
        <p className="flex items-center gap-2 text-sm text-link">
          <Icon className="size-4" aria-hidden />
          {final.kind_label}
        </p>
        <CardTitle className="font-heading text-xl">
          <Link href={`/championnats/${final.id}`} className="hover:underline">
            {final.kind === "legends" ? "Tournoi des Légendes" : `Championnat de ${final.city}`}
          </Link>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm text-muted-foreground">
        <p className="flex items-center gap-2">
          <CalendarIcon className="size-4" aria-hidden />
          {formatDateTime(final.tournament.starts_at)}
        </p>
        <p className="flex items-center gap-2">
          <MapPinIcon className="size-4" aria-hidden />
          {final.tournament.venue_name}, {final.tournament.venue_city}
        </p>
        <p className="flex items-center gap-2">
          <UsersIcon className="size-4" aria-hidden />
          {plural(final.qualifiers_count, "qualifié")}
        </p>
        {final.winner ? (
          <p className="font-medium text-foreground">
            Vainqueur :{" "}
            <Link href={`/joueurs/${final.winner.public_id}`} className="text-link underline">
              {final.winner.name}
            </Link>
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
