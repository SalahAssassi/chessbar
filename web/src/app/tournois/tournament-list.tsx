"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";

import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { TournamentCard } from "@/components/tournaments/tournament-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, type Paginated } from "@/lib/api";
import type { Tournament } from "@/lib/types";

const PERIODS = [
  { value: "", label: "À venir" },
  { value: "7", label: "7 prochains jours" },
  { value: "30", label: "30 prochains jours" },
] as const;

const dayFormat = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "Europe/Paris",
});

function query(city: string, days: string, page: number) {
  const params = new URLSearchParams({
    status: "published",
    starts_at__gte: new Date().toISOString(),
    page: String(page),
  });
  if (city.trim()) params.set("venue__city__iexact", city.trim());
  if (days) {
    const end = new Date();
    end.setDate(end.getDate() + Number(days));
    params.set("starts_at__lte", end.toISOString());
  }
  return `tournaments?${params}`;
}

/** Regroupe les tournois par jour (heure de Paris) pour un affichage façon calendrier. */
export function groupByDay(tournaments: Tournament[]): [string, Tournament[]][] {
  const groups = new Map<string, Tournament[]>();
  for (const t of tournaments) {
    const day = dayFormat.format(new Date(t.starts_at));
    groups.set(day, [...(groups.get(day) ?? []), t]);
  }
  return [...groups.entries()];
}

export function TournamentList() {
  const [city, setCity] = useState("");
  const [days, setDays] = useState("");
  const { data, isPending, error, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useInfiniteQuery({
      queryKey: ["tournaments", city.trim().toLowerCase(), days],
      queryFn: ({ pageParam }) => api<Paginated<Tournament>>(query(city, days, pageParam)),
      initialPageParam: 1,
      getNextPageParam: (last, pages) => (last.next ? pages.length + 1 : undefined),
      placeholderData: (previous) => previous,
    });
  const tournaments = data?.pages.flatMap((p) => p.results) ?? [];

  return (
    <div className="space-y-6">
      <form
        role="search"
        aria-label="Filtrer les tournois"
        className="grid gap-3 rounded-xl surface p-4 sm:grid-cols-[1fr_220px]"
        onSubmit={(e) => e.preventDefault()}
      >
        <div className="space-y-1.5">
          <Label htmlFor="filtre-ville">Ville</Label>
          <Input
            id="filtre-ville"
            placeholder="Toutes les villes"
            value={city}
            onChange={(e) => setCity(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filtre-periode">Période</Label>
          <select
            id="filtre-periode"
            value={days}
            onChange={(e) => setDays(e.target.value)}
            className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
          >
            {PERIODS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
      </form>

      {isPending ? (
        <LoadingState rows={4} label="Chargement des tournois" />
      ) : error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : !tournaments.length ? (
        <EmptyState
          title="Aucun tournoi pour ces critères"
          description="Élargis la période ou essaie une autre ville."
        />
      ) : (
        <>
          {groupByDay(tournaments).map(([day, items]) => (
            <section key={day} aria-label={day} className="space-y-3">
              <h2 className="text-xl capitalize">{day}</h2>
              <ul className="reveal-stagger grid gap-3 md:grid-cols-2">
                {items.map((t) => (
                  <li key={t.slug} className="reveal">
                    <TournamentCard tournament={t} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {hasNextPage ? (
            <div className="flex justify-center">
              <Button
                variant="outline"
                onClick={() => fetchNextPage()}
                disabled={isFetchingNextPage}
              >
                {isFetchingNextPage ? "Chargement…" : "Voir plus de tournois"}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
