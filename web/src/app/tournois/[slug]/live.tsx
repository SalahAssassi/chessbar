"use client";

import { useQuery } from "@tanstack/react-query";
import { RadioIcon } from "lucide-react";

import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { api } from "@/lib/api";
import type { Game, Round, StandingRow, Tournament } from "@/lib/types";

const LIVE_INTERVAL = 15_000;

const RESULT_LABELS: Record<Game["result"], string> = {
  "": "en cours",
  "1-0": "1 – 0",
  "0-1": "0 – 1",
  "1/2-1/2": "½ – ½",
  bye: "exempt",
};

function formatPoints(points: number) {
  return Number.isInteger(points) ? String(points) : String(points).replace(".", ",");
}

export function LiveResults({ tournament }: { tournament: Tournament }) {
  const live = tournament.status === "ongoing";
  const started = live || tournament.status === "finished";
  const interval = live ? LIVE_INTERVAL : false;
  const rounds = useQuery({
    queryKey: ["rounds", tournament.slug],
    enabled: started,
    queryFn: () => api<Round[]>(`tournaments/${tournament.slug}/rounds`),
    refetchInterval: interval,
  });
  const standings = useQuery({
    queryKey: ["standings", tournament.slug],
    enabled: started,
    queryFn: () => api<StandingRow[]>(`tournaments/${tournament.slug}/standings`),
    refetchInterval: interval,
  });

  if (!started) {
    return (
      <EmptyState
        title="Le tournoi n'a pas encore commencé"
        description="Les appariements et le classement s'afficheront ici en direct."
      />
    );
  }

  return (
    <div className="space-y-8">
      {live ? (
        <p className="flex items-center gap-2 text-sm font-medium text-success" aria-live="polite">
          <RadioIcon className="size-4 animate-pulse" aria-hidden /> En direct — mise à jour
          automatique
        </p>
      ) : null}

      <section aria-labelledby="classement" className="space-y-3">
        <h2 id="classement" className="text-2xl">
          Classement
        </h2>
        {standings.isPending ? (
          <LoadingState rows={3} />
        ) : standings.error ? (
          <ErrorState error={standings.error} onRetry={() => standings.refetch()} />
        ) : (
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-sm">
              <caption className="sr-only">
                Classement : points, puis Buchholz, puis nombre de victoires
              </caption>
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th scope="col" className="px-3 py-2">
                    #
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Joueur
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    Points
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    <abbr title="Somme des points des adversaires">Buch.</abbr>
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    Victoires
                  </th>
                </tr>
              </thead>
              <tbody>
                {standings.data.map((row) => (
                  <tr key={row.player_id} className="border-t">
                    <td className="px-3 py-2 font-medium">{row.rank}</td>
                    <th scope="row" className="px-3 py-2 text-left font-normal">
                      {row.name}
                    </th>
                    <td className="px-3 py-2 text-right font-semibold">
                      {formatPoints(row.points)}
                    </td>
                    <td className="px-3 py-2 text-right">{formatPoints(row.buchholz)}</td>
                    <td className="px-3 py-2 text-right">{row.wins}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="rondes" className="space-y-3">
        <h2 id="rondes" className="text-2xl">
          Rondes
        </h2>
        {rounds.isPending ? (
          <LoadingState rows={2} />
        ) : rounds.error ? (
          <ErrorState error={rounds.error} onRetry={() => rounds.refetch()} />
        ) : !rounds.data.length ? (
          <EmptyState title="Aucune ronde pour le moment" />
        ) : (
          [...rounds.data].reverse().map((round) => (
            <div key={round.number} className="rounded-xl border bg-card">
              <h3 className="border-b px-4 py-2 font-heading text-lg">
                Ronde {round.number}
                {round.is_complete ? "" : " — en cours"}
              </h3>
              <ul className="divide-y text-sm">
                {round.games.map((game) => (
                  <li
                    key={game.id}
                    className="grid grid-cols-[2rem_1fr_auto_1fr] items-center gap-2 px-4 py-2"
                  >
                    <span className="text-muted-foreground">T{game.board}</span>
                    <span className="truncate">{game.white_name}</span>
                    <span className="rounded bg-muted px-2 py-0.5 text-center font-mono text-xs">
                      {RESULT_LABELS[game.result]}
                    </span>
                    <span className="truncate text-right">{game.black_name ?? "—"}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
