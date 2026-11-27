"use client";

import { useQuery } from "@tanstack/react-query";
import { MapPinIcon, XIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";

import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { TournamentCard } from "@/components/tournaments/tournament-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { api, type Paginated } from "@/lib/api";
import { plural } from "@/lib/format";
import type { Tournament, VenuePin } from "@/lib/types";
import { cn } from "@/lib/utils";

// MapLibre manipule le DOM du navigateur : chargé uniquement côté client
const VenueMap = dynamic(() => import("./venue-map"), {
  ssr: false,
  loading: () => <Skeleton className="size-full rounded-none" />,
});

const PERIODS = [
  { value: "", label: "Toutes les dates" },
  { value: "7", label: "7 prochains jours" },
  { value: "30", label: "30 prochains jours" },
] as const;

function mapQuery(city: string, days: string) {
  const params = new URLSearchParams();
  if (city.trim()) params.set("city", city.trim());
  if (days) {
    const end = new Date();
    end.setDate(end.getDate() + Number(days));
    params.set("date_to", end.toISOString());
  }
  const query = params.toString();
  return query ? `venues/map?${query}` : "venues/map";
}

function UpcomingTournaments({ venue, days }: { venue: VenuePin; days: string }) {
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["venue-tournaments", venue.slug, days],
    queryFn: () => {
      const params = new URLSearchParams({
        venue__slug: venue.slug,
        status: "published",
        starts_at__gte: new Date().toISOString(),
      });
      if (days) {
        const end = new Date();
        end.setDate(end.getDate() + Number(days));
        params.set("starts_at__lte", end.toISOString());
      }
      return api<Paginated<Tournament>>(`tournaments?${params}`);
    },
  });
  if (isPending) return <LoadingState rows={2} label="Chargement des tournois" />;
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (!data.results.length) {
    return (
      <EmptyState
        title="Aucun tournoi prévu"
        description="Ce bar n'a pas encore de tournoi ouvert sur cette période."
      />
    );
  }
  return (
    <ul className="space-y-2">
      {data.results.map((t) => (
        <li key={t.slug}>
          <TournamentCard tournament={t} compact />
        </li>
      ))}
    </ul>
  );
}

export function MapExplorer() {
  const [city, setCity] = useState("");
  const [days, setDays] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["venue-map", city.trim().toLowerCase(), days],
    queryFn: () => api<VenuePin[]>(mapQuery(city, days)),
    placeholderData: (previous) => previous,
  });
  const venues = useMemo(() => data ?? [], [data]);
  const current = venues.find((v) => v.slug === selected) ?? null;

  return (
    <div className="grid min-h-[calc(100dvh-4rem)] lg:grid-cols-[380px_1fr]">
      <aside className="order-2 flex flex-col border-r bg-background lg:order-1 lg:max-h-[calc(100dvh-4rem)]">
        <form
          className="grid gap-3 border-b p-4"
          role="search"
          aria-label="Filtrer les bars"
          onSubmit={(e) => e.preventDefault()}
        >
          <div className="space-y-1.5">
            <Label htmlFor="ville">Ville</Label>
            <Input
              id="ville"
              placeholder="Paris, Lyon, Bruxelles…"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              autoComplete="address-level2"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="periode">Tournois</Label>
            <select
              id="periode"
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

        {current ? (
          <section aria-labelledby="bar-choisi" className="flex-1 space-y-4 overflow-y-auto p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 id="bar-choisi" className="text-2xl">
                  {current.name}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {current.address}, {current.city}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Revenir à la liste des bars"
                onClick={() => setSelected(null)}
              >
                <XIcon />
              </Button>
            </div>
            <h3 className="font-heading text-lg">Prochains tournois</h3>
            <UpcomingTournaments venue={current} days={days} />
          </section>
        ) : (
          <section aria-label="Liste des bars" className="flex-1 overflow-y-auto p-4">
            {isPending ? (
              <LoadingState rows={4} label="Chargement des bars" />
            ) : error ? (
              <ErrorState error={error} onRetry={() => refetch()} />
            ) : !venues.length ? (
              <EmptyState
                title="Aucun bar trouvé"
                description="Essaie une autre ville ou une période plus large."
              />
            ) : (
              <>
                <p className="mb-3 text-sm text-muted-foreground" aria-live="polite">
                  {plural(venues.length, "bar partenaire", "bars partenaires")}
                </p>
                <ul className="space-y-2">
                  {venues.map((venue) => (
                    <li key={venue.slug}>
                      <button
                        type="button"
                        onClick={() => setSelected(venue.slug)}
                        className="flex w-full items-start gap-3 rounded-lg border bg-card p-3 text-left transition-colors hover:border-brass"
                      >
                        <MapPinIcon
                          aria-hidden
                          className={cn(
                            "mt-0.5 size-5 shrink-0",
                            venue.upcoming_tournaments ? "text-brass" : "text-muted-foreground",
                          )}
                        />
                        <span>
                          <span className="block font-medium">{venue.name}</span>
                          <span className="block text-sm text-muted-foreground">
                            {venue.city} ·{" "}
                            {venue.upcoming_tournaments
                              ? plural(venue.upcoming_tournaments, "tournoi") + " à venir"
                              : "aucun tournoi prévu"}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        )}
      </aside>
      <div className="order-1 h-[55dvh] lg:order-2 lg:h-auto" aria-hidden>
        <VenueMap venues={venues} selected={selected} onSelect={setSelected} />
      </div>
    </div>
  );
}
