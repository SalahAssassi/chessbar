import type { Metadata } from "next";

import { PageHeader } from "@/components/states";

import { TournamentList } from "./tournament-list";

export const metadata: Metadata = {
  title: "Tournois d'échecs à venir",
  description: "Le calendrier des tournois d'échecs dans les bars partenaires ChessBar.",
};

export default function TournamentsPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
      <PageHeader
        title="Prochains tournois"
        description="Blitz, rapide ou cadence lente : réserve ta place dans un bar près de chez toi."
      />
      <TournamentList />
    </div>
  );
}
