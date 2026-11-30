"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";

import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, type Paginated } from "@/lib/api";
import type { LeaderboardRow, Season } from "@/lib/types";

export function Leaderboard() {
  const [season, setSeason] = useState("current");
  const [city, setCity] = useState("");
  const [page, setPage] = useState(1);
  const seasons = useQuery({
    queryKey: ["seasons"],
    queryFn: () => api<Season[]>("ratings/seasons"),
  });
  const board = useQuery({
    queryKey: ["leaderboard", season, city.trim().toLowerCase(), page],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page) });
      if (season) params.set("season", season);
      if (city.trim()) params.set("city", city.trim());
      return api<Paginated<LeaderboardRow>>(`ratings/leaderboard?${params}`);
    },
    placeholderData: (previous) => previous,
  });

  return (
    <div className="space-y-6">
      <form
        role="search"
        aria-label="Filtrer le classement"
        className="grid gap-3 rounded-xl surface p-4 sm:grid-cols-2"
        onSubmit={(e) => e.preventDefault()}
      >
        <div className="space-y-1.5">
          <Label htmlFor="saison">Saison</Label>
          <select
            id="saison"
            value={season}
            onChange={(e) => {
              setSeason(e.target.value);
              setPage(1);
            }}
            className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
          >
            <option value="current">Saison en cours</option>
            <option value="">Classement général</option>
            {seasons.data?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ville-classement">Ville</Label>
          <Input
            id="ville-classement"
            placeholder="Toutes les villes"
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </form>

      {board.isPending ? (
        <LoadingState rows={5} />
      ) : board.error ? (
        <ErrorState error={board.error} onRetry={() => board.refetch()} />
      ) : !board.data.results.length ? (
        <EmptyState
          title="Personne au classement"
          description="Aucune partie classée sur ce périmètre pour l'instant."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl surface">
            <table className="w-full text-sm">
              <caption className="sr-only">Classement Elo</caption>
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th scope="col" className="px-4 py-2">
                    Rang
                  </th>
                  <th scope="col" className="px-4 py-2">
                    Joueur
                  </th>
                  <th scope="col" className="px-4 py-2 text-right">
                    Elo
                  </th>
                  <th scope="col" className="px-4 py-2 text-right">
                    Parties
                  </th>
                </tr>
              </thead>
              <tbody>
                {board.data.results.map((row) => (
                  <tr key={row.public_id} className="border-t">
                    <td className="px-4 py-2 font-medium tabular-nums">{row.rank}</td>
                    <th scope="row" className="px-4 py-2 text-left font-normal">
                      <Link
                        href={`/joueurs/${row.public_id}`}
                        className="hover:text-brass pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center"
                      >
                        {row.name}
                      </Link>
                    </th>
                    <td className="px-4 py-2 text-right font-semibold tabular-nums">
                      {row.rating}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{row.games}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <nav aria-label="Pages du classement" className="flex justify-between">
            <Button
              variant="outline"
              disabled={!board.data.previous}
              onClick={() => setPage((p) => p - 1)}
            >
              Précédent
            </Button>
            <Button
              variant="outline"
              disabled={!board.data.next}
              onClick={() => setPage((p) => p + 1)}
            >
              Suivant
            </Button>
          </nav>
        </>
      )}
    </div>
  );
}
