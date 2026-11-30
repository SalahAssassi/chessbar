import { CalendarIcon, ClockIcon, MapPinIcon, SwordsIcon, TrophyIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/format";
import { publicApi } from "@/lib/server/public-api";
import type { Tournament } from "@/lib/types";

import { Booking } from "./booking";
import { LiveResults } from "./live";

const FORMAT_LABELS: Record<Tournament["format"], string> = {
  auto: "Toutes rondes ou système suisse selon le nombre de joueurs",
  round_robin: "Toutes rondes (Round Robin)",
  swiss: "Système suisse",
};

async function getTournament(slug: string) {
  if (!/^[\w-]+$/.test(slug)) return null;
  return publicApi<Tournament>(`tournaments/${slug}/`);
}

export async function generateMetadata({
  params,
}: PageProps<"/tournois/[slug]">): Promise<Metadata> {
  const tournament = await getTournament((await params).slug);
  if (!tournament) return { title: "Tournoi introuvable" };
  const description = `${tournament.title} au ${tournament.venue.name} (${tournament.venue.city}), le ${formatDateTime(tournament.starts_at)}. Cadence ${tournament.time_control}.`;
  return {
    title: `${tournament.title} — ${tournament.venue.city}`,
    description,
    openGraph: { title: tournament.title, description, type: "website" },
  };
}

function TournamentSkeleton() {
  return (
    <div
      className="mx-auto max-w-6xl space-y-6 px-4 py-12 sm:py-16"
      role="status"
      aria-label="Chargement du tournoi"
    >
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

/** Le squelette est statique ; la fiche (données vivantes) est diffusée à la demande. */
export default function TournamentPage({ params }: PageProps<"/tournois/[slug]">) {
  return (
    <Suspense fallback={<TournamentSkeleton />}>
      <TournamentDetail params={params} />
    </Suspense>
  );
}

async function TournamentDetail({ params }: Pick<PageProps<"/tournois/[slug]">, "params">) {
  const tournament = await getTournament((await params).slug);
  if (!tournament) notFound();
  const { venue } = tournament;

  // Données structurées « Event » pour les moteurs de recherche
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: tournament.title,
    startDate: tournament.starts_at,
    eventStatus:
      tournament.status === "cancelled"
        ? "https://schema.org/EventCancelled"
        : "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: {
      "@type": "Place",
      name: venue.name,
      address: {
        "@type": "PostalAddress",
        streetAddress: venue.address,
        addressLocality: venue.city,
      },
    },
    offers: {
      "@type": "Offer",
      price: (tournament.ticket_price_cents / 100).toFixed(2),
      priceCurrency: "EUR",
      availability:
        tournament.spots_left > 0 ? "https://schema.org/InStock" : "https://schema.org/SoldOut",
    },
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
      <script
        type="application/ld+json"
        // JSON sérialisé côté serveur ; « < » échappé pour empêcher toute fermeture de balise
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <nav aria-label="Fil d'Ariane" className="mb-4 text-sm text-muted-foreground">
        <Link
          href="/tournois"
          className="hover:text-foreground pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center"
        >
          Tournois
        </Link>{" "}
        / <span aria-current="page">{tournament.title}</span>
      </nav>
      <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <header className="space-y-3">
            {tournament.final ? (
              <Link
                href={`/championnats/${tournament.final.id}`}
                className="inline-flex items-center gap-2 rounded-full border border-brass/60 px-3 py-1 text-sm text-link hover:bg-brass/10"
              >
                <TrophyIcon className="size-4" aria-hidden />
                {tournament.final.kind_label}
                {tournament.final.city ? ` · ${tournament.final.city}` : ""} — réservé aux qualifiés
              </Link>
            ) : null}
            <h1 className="text-4xl leading-[1.1] sm:text-5xl">{tournament.title}</h1>
            <ul className="grid gap-2 text-muted-foreground sm:grid-cols-2">
              <li className="flex items-center gap-2">
                <CalendarIcon className="size-4" aria-hidden />
                {formatDateTime(tournament.starts_at)}
              </li>
              <li className="flex items-center gap-2">
                <MapPinIcon className="size-4" aria-hidden />
                {venue.name}, {venue.address}, {venue.city}
              </li>
              <li className="flex items-center gap-2">
                <ClockIcon className="size-4" aria-hidden />
                Cadence {tournament.time_control}
              </li>
              <li className="flex items-center gap-2">
                <SwordsIcon className="size-4" aria-hidden />
                {tournament.format === "swiss"
                  ? `${FORMAT_LABELS.swiss}, ${tournament.swiss_rounds} rondes`
                  : FORMAT_LABELS[tournament.format]}
              </li>
            </ul>
          </header>
          {tournament.description ? (
            <p className="max-w-prose whitespace-pre-line">{tournament.description}</p>
          ) : null}
          <LiveResults tournament={tournament} />
        </div>
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <Suspense fallback={<Skeleton className="h-48 w-full" />}>
            <Booking tournament={tournament} />
          </Suspense>
        </aside>
      </div>
    </div>
  );
}
