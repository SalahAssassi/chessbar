"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";

import { MonthReport } from "@/components/reports/month-report";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, type Paginated } from "@/lib/api";
import { euros, formatDateTime } from "@/lib/format";
import { TOURNAMENT_STATUS_LABELS, type Tournament } from "@/lib/types";

import { TournamentForm } from "./tournament-form";

export default function OrganizerPage() {
  const [creating, setCreating] = useState(false);
  const tournaments = useQuery({
    queryKey: ["organized"],
    queryFn: () => api<Paginated<Tournament>>("tournaments/organized"),
  });

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-12 sm:py-16">
      <PageHeader
        title="Organisation"
        description="Crée tes tournois, lance les rondes et saisis les résultats."
        actions={
          <Button onClick={() => setCreating((v) => !v)}>
            {creating ? "Fermer" : "Nouveau tournoi"}
          </Button>
        }
      />
      {creating ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">Nouveau tournoi</CardTitle>
          </CardHeader>
          <CardContent>
            <TournamentForm />
          </CardContent>
        </Card>
      ) : null}

      <section aria-labelledby="mes-tournois-orga" className="space-y-3">
        <h2 id="mes-tournois-orga" className="text-2xl">
          Mes tournois
        </h2>
        {tournaments.isPending ? (
          <LoadingState rows={3} />
        ) : tournaments.error ? (
          <ErrorState error={tournaments.error} onRetry={() => tournaments.refetch()} />
        ) : !tournaments.data.results.length ? (
          <EmptyState
            title="Aucun tournoi"
            description="Crée ton premier tournoi en quelques clics."
          />
        ) : (
          <ul className="divide-y rounded-xl surface">
            {tournaments.data.results.map((t) => (
              <li key={t.slug}>
                <Link
                  href={`/espace/organisateur/${t.slug}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-muted/40"
                >
                  <span>
                    <span className="block font-medium">{t.title}</span>
                    <span className="text-sm text-muted-foreground">
                      {formatDateTime(t.starts_at)} · {t.venue.name} ·{" "}
                      {t.ticket_price_cents ? euros(t.ticket_price_cents) : "Gratuit"}
                    </span>
                  </span>
                  <span className="flex gap-2">
                    {t.status === "draft" && !t.venue_approved ? (
                      <Badge variant="outline">Accord du bar en attente</Badge>
                    ) : null}
                    <Badge variant={t.status === "ongoing" ? "default" : "secondary"}>
                      {TOURNAMENT_STATUS_LABELS[t.status]}
                    </Badge>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="revenus-orga" className="space-y-3">
        <h2 id="revenus-orga" className="text-2xl">
          Bilan du mois
        </h2>
        <MonthReport
          path="tournaments/organizer-report"
          kpis={(r) => [
            { label: "Tournois", value: String(r.tournaments_count) },
            { label: "Participants", value: String(r.players) },
            { label: "Taux de remplissage", value: `${String(r.fill_rate).replace(".", ",")} %` },
            { label: "CA des tickets", value: euros(r.gross_revenue_cents ?? 0) },
          ]}
        />
      </section>
    </div>
  );
}
