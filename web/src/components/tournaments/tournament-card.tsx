import { ArrowRightIcon, CalendarIcon, ClockIcon, MapPinIcon, UsersIcon } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { dateParts, euros, formatDateTime, plural } from "@/lib/format";
import type { Tournament } from "@/lib/types";
import { cn } from "@/lib/utils";

export function SpotsBadge({ tournament }: { tournament: Tournament }) {
  if (tournament.status !== "published") return null;
  if (tournament.spots_left === 0) {
    return <Badge className="bg-ruby text-ivory">Complet</Badge>;
  }
  return (
    <Badge className="bg-emerald text-ivory">
      {plural(tournament.spots_left, "place")} {tournament.spots_left > 1 ? "libres" : "libre"}
    </Badge>
  );
}

export function priceLabel(cents: number) {
  return cents === 0 ? "Gratuit" : euros(cents);
}

export function TournamentCard({
  tournament,
  compact = false,
}: {
  tournament: Tournament;
  compact?: boolean;
}) {
  const { day, month } = dateParts(tournament.starts_at);
  return (
    <Link
      href={`/tournois/${tournament.slug}`}
      className={cn("group flex surface-interactive gap-4 rounded-xl", compact ? "p-3" : "p-5")}
    >
      {!compact ? (
        // Pastille de calendrier : repère visuel rapide dans une longue liste
        <div
          aria-hidden
          className="flex w-14 shrink-0 flex-col items-center justify-center self-start rounded-lg border border-brass/30 bg-brass/10 py-2 leading-none"
        >
          <span className="font-heading text-2xl text-brass">{day}</span>
          <span className="mt-1 text-[0.7rem] font-medium tracking-wider text-muted-foreground uppercase">
            {month}
          </span>
        </div>
      ) : null}
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <h3
            className={cn(
              "font-heading transition-colors group-hover:text-brass",
              compact ? "text-base" : "text-xl",
            )}
          >
            {tournament.title}
          </h3>
          <SpotsBadge tournament={tournament} />
        </div>
        <dl className="mt-2 grid gap-1 text-sm text-muted-foreground">
          <div className="flex items-center gap-2">
            <dt className="sr-only">Date</dt>
            <CalendarIcon className="size-4" aria-hidden />
            <dd>{formatDateTime(tournament.starts_at)}</dd>
          </div>
          {!compact ? (
            <div className="flex items-center gap-2">
              <dt className="sr-only">Lieu</dt>
              <MapPinIcon className="size-4" aria-hidden />
              <dd>
                {tournament.venue.name}, {tournament.venue.city}
              </dd>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="flex items-center gap-2">
              <ClockIcon className="size-4" aria-hidden />
              <span className="sr-only">Cadence </span>
              {tournament.time_control}
            </span>
            <span className="flex items-center gap-2">
              <UsersIcon className="size-4" aria-hidden />
              {plural(tournament.max_players, "joueur")}
            </span>
            <span className="font-medium text-foreground">
              {priceLabel(tournament.ticket_price_cents)}
            </span>
          </div>
        </dl>
      </div>
      {!compact ? (
        <ArrowRightIcon
          aria-hidden
          className="size-5 shrink-0 self-center text-muted-foreground transition-[color,transform] duration-200 group-hover:translate-x-1 group-hover:text-brass motion-reduce:group-hover:translate-x-0"
        />
      ) : null}
    </Link>
  );
}
