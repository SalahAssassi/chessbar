"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { toast } from "sonner";

import { StatsPanel } from "@/components/player/stats-panel";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/states";
import { TournamentCard } from "@/components/tournaments/tournament-card";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useMe } from "@/hooks/use-me";
import { api, ApiError, type Paginated } from "@/lib/api";
import { formatDate, plural } from "@/lib/format";
import type {
  PlayerStats,
  RegistrationWithTournament,
  SubscriptionStatus,
  Wallet,
} from "@/lib/types";

function MyTournaments() {
  const { data, isPending, error, refetch, dataUpdatedAt } = useQuery({
    queryKey: ["my-registrations"],
    queryFn: () => api<Paginated<RegistrationWithTournament>>("tournaments/registrations"),
  });
  if (isPending) return <LoadingState rows={2} />;
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  const now = dataUpdatedAt; // instant du chargement : « à venir » / « passé » stables au rendu
  const isPast = (r: RegistrationWithTournament) =>
    ["finished", "cancelled"].includes(r.tournament.status) ||
    new Date(r.tournament.starts_at).getTime() < now;
  const upcoming = data.results.filter((r) => !isPast(r));
  const past = data.results.filter(isPast);
  if (!data.results.length) {
    return (
      <EmptyState
        title="Aucune inscription pour l'instant"
        description="Trouve un tournoi près de chez toi et réserve ta place."
        action={
          <Link href="/tournois" className={buttonVariants()}>
            Voir les tournois
          </Link>
        }
      />
    );
  }
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h3 className="text-lg">À venir</h3>
        {upcoming.length ? (
          <ul className="grid gap-3 md:grid-cols-2">
            {upcoming.map((r) => (
              <li key={r.tournament.slug} className="space-y-1">
                <TournamentCard tournament={r.tournament} />
                {r.status === "pending_payment" ? (
                  <Badge variant="outline">Paiement en attente</Badge>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Aucun tournoi à venir.</p>
        )}
      </div>
      {past.length ? (
        <div className="space-y-2">
          <h3 className="text-lg">Historique</h3>
          <ul className="divide-y rounded-xl surface text-sm">
            {past.map((r) => (
              <li key={r.tournament.slug} className="flex justify-between gap-3 px-4 py-2">
                <Link href={`/tournois/${r.tournament.slug}`} className="hover:text-brass">
                  {r.tournament.title} — {r.tournament.venue.city}
                </Link>
                <span className="text-muted-foreground">{formatDate(r.tournament.starts_at)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function TicketsCard() {
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["wallet"],
    queryFn: () => api<Wallet>("ticketing/wallet"),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Mes tickets</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {isPending ? (
          <LoadingState rows={1} />
        ) : error ? (
          <ErrorState error={error} onRetry={() => refetch()} />
        ) : (
          <>
            <p className="font-heading text-4xl tabular-nums">{data.balance}</p>
            <p className="text-sm text-muted-foreground">
              Encore {plural(data.tickets_until_free, "ticket")} à acheter avant le prochain ticket
              offert.
            </p>
            <progress
              className="h-2 w-full accent-brass"
              max={10}
              value={10 - data.tickets_until_free}
              aria-label="Progression vers le ticket offert"
            />
            <Link href="/tarifs" className={buttonVariants({ variant: "outline" })}>
              Acheter un pack
            </Link>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function SubscriptionCard() {
  const client = useQueryClient();
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["subscription"],
    queryFn: () => api<SubscriptionStatus>("ticketing/subscription"),
  });
  const renewal = useMutation({
    mutationFn: (renew: boolean) =>
      api("ticketing/subscription/renewal", { method: "POST", json: { renew } }),
    onSuccess: (_, renew) => {
      toast.success(renew ? "Renouvellement réactivé." : "Abonnement résilié en fin de période.");
      client.invalidateQueries({ queryKey: ["subscription"] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Action impossible."),
  });
  const sub = data?.subscription;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Mon abonnement</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {isPending ? (
          <LoadingState rows={1} />
        ) : error ? (
          <ErrorState error={error} onRetry={() => refetch()} />
        ) : !sub ? (
          <>
            <p className="text-muted-foreground">
              4 tournois par mois inclus, dès 13,99 € par mois.
            </p>
            <Link href="/tarifs" className={buttonVariants({ variant: "outline" })}>
              Découvrir l&apos;abonnement
            </Link>
          </>
        ) : (
          <>
            <p className="font-medium">
              {sub.plan.name}
              {sub.is_gift ? " (offert)" : ""}
            </p>
            <p>
              {plural(
                data.remaining_this_month,
                "tournoi inclus restant",
                "tournois inclus restants",
              )}{" "}
              ce mois-ci.
            </p>
            {sub.current_period_end ? (
              <p className="text-muted-foreground">
                {sub.renews ? "Renouvellement le " : "Fin le "}
                {formatDate(sub.current_period_end)}
              </p>
            ) : null}
            {!sub.is_gift ? (
              <Button
                variant="outline"
                disabled={renewal.isPending}
                onClick={() => renewal.mutate(!sub.renews)}
              >
                {sub.renews ? "Résilier en fin de période" : "Reprendre le renouvellement"}
              </Button>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function MyStats({ publicId }: { publicId: string }) {
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["player-stats", publicId],
    queryFn: () => api<PlayerStats>(`ratings/players/${publicId}`),
  });
  if (isPending) return <LoadingState rows={3} />;
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  return <StatsPanel stats={data} />;
}

export default function PlayerSpacePage() {
  const { data: me, isPending, error, refetch } = useMe();
  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-12 sm:py-16">
      <PageHeader
        title="Mes tournois et tickets"
        actions={
          me ? (
            <Link
              href={`/joueurs/${me.public_id}`}
              className={buttonVariants({ variant: "outline" })}
            >
              Mon profil public
            </Link>
          ) : null
        }
      />
      {isPending ? (
        <LoadingState />
      ) : error || !me ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
            <section aria-labelledby="mes-tournois" className="space-y-3">
              <h2 id="mes-tournois" className="text-2xl">
                Mes tournois
              </h2>
              <MyTournaments />
            </section>
            <div className="space-y-4">
              <TicketsCard />
              <SubscriptionCard />
            </div>
          </div>
          <section aria-labelledby="mes-stats" className="space-y-3">
            <h2 id="mes-stats" className="text-2xl">
              Mes statistiques
            </h2>
            <MyStats publicId={me.public_id} />
          </section>
        </>
      )}
    </div>
  );
}
