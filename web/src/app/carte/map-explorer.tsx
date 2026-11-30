"use client";

import { useQuery } from "@tanstack/react-query";
import { LoaderIcon, MapIcon, MapPinIcon, XIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";

import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { TournamentCard } from "@/components/tournaments/tournament-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { plural } from "@/lib/format";
import type { Venue } from "@/lib/types";
import { cn } from "@/lib/utils";

import {
  fetchAllVenues,
  filtersError,
  type MapFilters,
  type MapPoint,
  previewBounds,
  previewPosition,
  toPoints,
  upcomingTournaments,
} from "./data";

// MapLibre manipule le DOM du navigateur : chargé uniquement côté client
const VenueMap = dynamic(() => import("./venue-map"), {
  ssr: false,
  loading: () => <Skeleton className="size-full rounded-none" />,
});

/** Précharge le code de la carte dès que l'on s'apprête à toucher le bouton. */
const preloadMap = () => void import("./venue-map");

/**
 * Aperçu léger à la place de la carte : les bars en points laiton sur le motif d'échiquier,
 * sans bibliothèque cartographique ni fond de carte à télécharger. La vraie carte
 * (MapLibre, lourde sur mobile) ne se charge que si l'on touche « Afficher la carte ».
 */
function MapPreview({ points, onShow }: { points: MapPoint[]; onShow: () => void }) {
  const bounds = previewBounds(points);
  return (
    <div className="relative size-full overflow-hidden bg-muted/40 bg-chess">
      {/* Le bas est réservé au bouton : les points restent visibles au-dessus */}
      <div aria-hidden className="absolute inset-x-6 top-6 bottom-24">
        {points.map((p) => {
          const { x, y } = previewPosition(p.latitude, p.longitude, bounds);
          return (
            <span
              key={p.slug}
              className={cn(
                "absolute size-2.5 -translate-1/2 rounded-full ring-2 ring-background",
                p.upcoming > 0 ? "bg-brass" : "bg-muted-foreground/60",
              )}
              style={{ left: `${x}%`, top: `${y}%` }}
            />
          );
        })}
      </div>
      <div className="absolute inset-x-0 bottom-0 flex justify-center p-3">
        <div className="flex flex-col items-center gap-1.5 rounded-xl surface px-4 py-3 text-center">
          <Button size="lg" onClick={onShow} onPointerEnter={preloadMap} onFocus={preloadMap}>
            <MapIcon aria-hidden /> Afficher la carte
          </Button>
          <p className="text-xs text-muted-foreground">
            Carte interactive de l&apos;Europe : chargée à la demande.
          </p>
        </div>
      </div>
    </div>
  );
}

function UpcomingTournaments({ venue }: { venue: Venue }) {
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["venue-upcoming", venue.slug],
    queryFn: () => upcomingTournaments(venue.slug),
  });
  if (isPending) return <LoadingState rows={2} label="Chargement des tournois" />;
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (!data.results.length) {
    return (
      <EmptyState
        title="Aucun tournoi à venir"
        description="Ce bar n'a pas encore de tournoi prévu. Reviens bientôt !"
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

/** Bar choisi : panneau latéral sur ordinateur, panneau en bas d'écran sur mobile. */
function VenuePanel({ venue, onClose }: { venue: Venue; onClose: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [venue.slug]);
  const geolocated = venue.latitude !== null && venue.longitude !== null;

  return (
    <section
      aria-labelledby="bar-choisi"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      className={cn(
        // Mobile : bottom sheet au-dessus de la carte
        "fixed inset-x-0 bottom-0 z-30 max-h-[65dvh] space-y-4 overflow-y-auto rounded-t-2xl border-t bg-background p-4 shadow-2xl",
        // Ordinateur : panneau dans la colonne latérale
        "lg:static lg:z-auto lg:max-h-none lg:flex-1 lg:rounded-none lg:border-t-0 lg:shadow-none",
      )}
    >
      <div aria-hidden className="mx-auto h-1.5 w-12 rounded-full bg-muted lg:hidden" />
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 id="bar-choisi" ref={heading} tabIndex={-1} className="text-2xl outline-none">
            {venue.name}
          </h2>
          <p className="text-sm text-muted-foreground">
            {venue.address}, {venue.city}
          </p>
          {!geolocated ? (
            <p className="text-sm text-muted-foreground">Position non renseignée sur la carte.</p>
          ) : null}
        </div>
        <Button variant="ghost" size="icon" aria-label="Fermer la fiche du bar" onClick={onClose}>
          <XIcon />
        </Button>
      </div>
      <h3 className="font-heading text-lg">Prochains tournois</h3>
      <UpcomingTournaments venue={venue} />
    </section>
  );
}

export function MapExplorer() {
  const [city, setCity] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [showMap, setShowMap] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const items = useRef(new Map<string, HTMLButtonElement>());
  const returnFocus = useRef<string | null>(null);

  // La ville est saisie au clavier : on attend la fin de la frappe avant de requêter
  const deferredCity = useDeferredValue(city);
  const filters: MapFilters = { city: deferredCity.trim(), from, to };
  const invalid = filtersError(filters);
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["venues-all", filters.city.toLowerCase(), from, to],
    queryFn: () => fetchAllVenues(filters),
    enabled: !invalid,
    placeholderData: (previous) => previous,
  });
  const venues = useMemo(() => data ?? [], [data]);
  const points = useMemo(() => toPoints(venues), [venues]);
  const current = venues.find((v) => v.slug === selected) ?? null;

  // À la fermeture du panneau, le focus revient sur le bar dans la liste
  useEffect(() => {
    if (current || !returnFocus.current) return;
    items.current.get(returnFocus.current)?.focus();
    returnFocus.current = null;
  }, [current]);

  function close() {
    returnFocus.current = selected;
    setSelected(null);
  }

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
          <fieldset className="grid grid-cols-2 gap-3">
            <legend className="mb-1.5 text-sm font-medium">Tournois entre le</legend>
            <div className="space-y-1.5">
              <Label htmlFor="du" className="text-muted-foreground">
                Du
              </Label>
              <Input id="du" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="au" className="text-muted-foreground">
                Au
              </Label>
              <Input
                id="au"
                type="date"
                value={to}
                min={from || undefined}
                onChange={(e) => setTo(e.target.value)}
                aria-invalid={invalid ? true : undefined}
                aria-describedby={invalid ? "periode-erreur" : undefined}
              />
            </div>
          </fieldset>
          {invalid ? (
            <p id="periode-erreur" role="alert" className="text-sm text-destructive">
              {invalid}
            </p>
          ) : null}
          {city || from || to ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="justify-self-start"
              onClick={() => {
                setCity("");
                setFrom("");
                setTo("");
              }}
            >
              Effacer les filtres
            </Button>
          ) : null}
        </form>

        {current ? <VenuePanel key={current.slug} venue={current} onClose={close} /> : null}

        <section
          aria-label="Liste des bars"
          className={cn("flex-1 overflow-y-auto p-4", current && "lg:hidden")}
        >
          {isPending && !invalid ? (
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
                {venues.map((venue) => {
                  const active = venue.slug === selected;
                  const geolocated = venue.latitude !== null && venue.longitude !== null;
                  const upcoming = venue.upcoming_tournaments ?? 0;
                  return (
                    <li key={venue.slug}>
                      <button
                        type="button"
                        ref={(el) => {
                          if (el) items.current.set(venue.slug, el);
                          else items.current.delete(venue.slug);
                        }}
                        aria-pressed={active}
                        onClick={() => setSelected(venue.slug)}
                        className={cn(
                          "flex w-full surface-interactive items-start gap-3 rounded-lg p-3 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                          active && "border-brass",
                        )}
                      >
                        <MapPinIcon
                          aria-hidden
                          className={cn(
                            "mt-0.5 size-5 shrink-0",
                            upcoming ? "text-brass" : "text-muted-foreground",
                          )}
                        />
                        <span>
                          <span className="block font-medium">{venue.name}</span>
                          <span className="block text-sm text-muted-foreground">
                            {venue.city} ·{" "}
                            {upcoming
                              ? `${plural(upcoming, "tournoi")} à venir`
                              : "aucun tournoi prévu"}
                            {geolocated ? "" : " · pas encore sur la carte"}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      </aside>
      <div
        role="region"
        aria-label="Carte des bars partenaires (la liste propose les mêmes bars)"
        className={cn(
          "relative order-1 lg:order-2 lg:h-auto",
          // Aperçu moins haut sur mobile : la liste des bars est visible tout de suite
          showMap ? "h-[55dvh]" : "h-64",
        )}
      >
        {showMap ? (
          <VenueMap
            points={points}
            selected={selected}
            onSelect={setSelected}
            onReady={() => setMapReady(true)}
          />
        ) : (
          <MapPreview points={points} onShow={() => setShowMap(true)} />
        )}
        {/* Le fond de carte peut mettre plusieurs secondes à arriver sur mobile */}
        {!showMap || mapReady ? null : (
          <div
            role="status"
            className="pointer-events-none absolute inset-0 grid place-items-center bg-muted/60"
          >
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <LoaderIcon className="size-4 animate-spin" aria-hidden />
              Chargement de la carte…
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
