import { TrophyIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/states";
import { buttonVariants } from "@/components/ui/button";

import { Leaderboard } from "./leaderboard";

export const metadata: Metadata = {
  title: "Classement Elo",
  description: "Le classement Elo des joueurs ChessBar, par saison et par ville.",
};

export default function RankingsPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:py-16">
      <PageHeader
        title="Classements"
        description="Elo interne mis à jour à chaque partie. Saisons : janvier–juin et juillet–décembre."
        actions={
          <Link href="/championnats" className={buttonVariants({ variant: "outline" })}>
            <TrophyIcon aria-hidden /> Phases finales
          </Link>
        }
      />
      <Leaderboard />
    </div>
  );
}
