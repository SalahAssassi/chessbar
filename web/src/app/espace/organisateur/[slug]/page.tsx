import { Suspense } from "react";

import { LoadingState } from "@/components/states";

import { ManageTournament } from "./manage";

export default function ManageTournamentPage({ params }: PageProps<"/espace/organisateur/[slug]">) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-4 py-12 sm:py-16">
          <LoadingState rows={4} />
        </div>
      }
    >
      <ManageTournament params={params} />
    </Suspense>
  );
}
