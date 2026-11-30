import { MedalIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { StatsPanel } from "@/components/player/stats-panel";
import { LoadingState } from "@/components/states";
import { publicApi } from "@/lib/server/public-api";
import type { PlayerStats, UserBadge } from "@/lib/types";

const UUID = /^[0-9a-f-]{36}$/i;

async function getPlayer(publicId: string) {
  if (!UUID.test(publicId)) return null;
  return publicApi<PlayerStats>(`ratings/players/${publicId}/`);
}

export async function generateMetadata({
  params,
}: PageProps<"/joueurs/[publicId]">): Promise<Metadata> {
  const player = await getPlayer((await params).publicId);
  if (!player) return { title: "Joueur introuvable" };
  return {
    title: `${player.name} — Elo ${player.rating}`,
    description: `Profil ChessBar de ${player.name} : Elo ${player.rating}, ${player.overall.games} parties classées.`,
  };
}

async function Profile({ params }: Pick<PageProps<"/joueurs/[publicId]">, "params">) {
  const { publicId } = await params;
  const player = await getPlayer(publicId);
  if (!player) notFound();
  const badges = (await publicApi<UserBadge[]>(`loyalty/players/${publicId}/badges/`)) ?? [];
  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <p className="text-sm font-semibold tracking-widest text-brass uppercase">Profil joueur</p>
        <h1 className="text-4xl leading-[1.1] sm:text-5xl">{player.name}</h1>
      </header>
      {badges.length ? (
        <ul aria-label="Badges" className="flex flex-wrap gap-2">
          {badges.map((b) => (
            <li
              key={`${b.badge.code}-${b.awarded_at}`}
              className="flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-sm"
              title={b.badge.description}
            >
              <MedalIcon className="size-4 text-brass" aria-hidden />
              {b.badge.name}
              {b.venue ? ` · ${b.venue}` : ""}
            </li>
          ))}
        </ul>
      ) : null}
      <StatsPanel stats={player} />
    </div>
  );
}

export default function PlayerPage({ params }: PageProps<"/joueurs/[publicId]">) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
      <Suspense fallback={<LoadingState rows={4} label="Chargement du profil" />}>
        <Profile params={params} />
      </Suspense>
    </div>
  );
}
