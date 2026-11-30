"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileTextIcon } from "lucide-react";
import { Suspense, useState } from "react";
import { toast } from "sonner";

import { ConnectCard } from "@/components/payments/connect-card";
import { MonthReport } from "@/components/reports/month-report";
import { ErrorState, LoadingState, PageHeader } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api, ApiError, type Paginated } from "@/lib/api";
import { euros, formatDate, formatDateTime } from "@/lib/format";
import type { Invoice, Tournament, Venue } from "@/lib/types";

import { VenueForm } from "./venue-form";

const STATUS: Record<Venue["status"], { label: string; className: string }> = {
  pending: { label: "En attente de validation", className: "bg-brass text-ink" },
  active: { label: "Active", className: "bg-[#24654a] text-ivory" },
  suspended: { label: "Suspendue", className: "bg-ruby text-ivory" },
};

const WIDGET_BASE = (process.env.NEXT_PUBLIC_WIDGET_BASE ?? "http://127.0.0.1:8000").replace(
  /\/$/,
  "",
);

function PendingTournaments({ venue }: { venue: Venue }) {
  const client = useQueryClient();
  const key = ["venue-pending", venue.slug];
  const pending = useQuery({
    queryKey: key,
    queryFn: () =>
      api<Paginated<Tournament>>(
        `tournaments?venue__slug=${venue.slug}&venue_approved=false&status=draft`,
      ),
  });
  const decide = useMutation({
    mutationFn: ({ slug, approve }: { slug: string; approve: boolean }) =>
      api(`tournaments/${slug}/${approve ? "approve" : "reject"}`, { method: "POST" }),
    onSuccess: (_, { approve }) => {
      toast.success(approve ? "Tournoi accepté." : "Tournoi refusé.");
      client.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Action impossible."),
  });
  if (pending.isPending) return <LoadingState rows={1} />;
  if (pending.error) return <ErrorState error={pending.error} onRetry={() => pending.refetch()} />;
  if (!pending.data.results.length) {
    return <p className="text-sm text-muted-foreground">Aucun tournoi en attente de ton accord.</p>;
  }
  return (
    <ul className="space-y-2">
      {pending.data.results.map((t) => (
        <li
          key={t.slug}
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
        >
          <div>
            <p className="font-medium">{t.title}</p>
            <p className="text-sm text-muted-foreground">
              {formatDateTime(t.starts_at)} · {t.max_players} joueurs · cadence {t.time_control}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={decide.isPending}
              onClick={() => decide.mutate({ slug: t.slug, approve: true })}
            >
              Accepter
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={decide.isPending}
              onClick={() =>
                window.confirm("Refuser ce tournoi ? Il sera annulé.") &&
                decide.mutate({ slug: t.slug, approve: false })
              }
            >
              Refuser
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Invoices({ venue }: { venue: Venue }) {
  const invoices = useQuery({
    queryKey: ["invoices", venue.slug],
    queryFn: () => api<Paginated<Invoice>>(`venues/${venue.slug}/invoices`),
  });
  if (invoices.isPending) return <LoadingState rows={1} />;
  if (invoices.error)
    return <ErrorState error={invoices.error} onRetry={() => invoices.refetch()} />;
  if (!invoices.data.results.length) {
    return <p className="text-sm text-muted-foreground">Aucune facture pour l&apos;instant.</p>;
  }
  return (
    <ul className="divide-y rounded-lg border text-sm">
      {invoices.data.results.map((inv) => (
        <li
          key={inv.number}
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
        >
          <span>
            {inv.number} — {formatDate(inv.month)} · {inv.players_count} joueurs ·{" "}
            <strong>{euros(inv.amount_cents)}</strong>
          </span>
          <span className="flex items-center gap-3">
            <Badge variant={inv.status === "paid" ? "default" : "outline"}>
              {inv.status === "paid" ? "Payée" : inv.status === "issued" ? "À régler" : "Annulée"}
            </Badge>
            <a
              href={`/api/backend/venues/${venue.slug}/invoices/${inv.number}/pdf`}
              className="flex items-center gap-1 text-link underline-offset-4 hover:underline"
              download
            >
              <FileTextIcon className="size-4" aria-hidden /> PDF
            </a>
          </span>
        </li>
      ))}
    </ul>
  );
}

function VenuePanel({ venue }: { venue: Venue }) {
  const [editing, setEditing] = useState(false);
  const widget = `<iframe src="${WIDGET_BASE}/widget/bars/${venue.slug}/" title="Tournois d'échecs — ${venue.name}" width="100%" height="420" style="border:0"></iframe>`;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-3xl">{venue.name}</h2>
        <Badge className={STATUS[venue.status].className}>{STATUS[venue.status].label}</Badge>
        <Button variant="outline" size="sm" onClick={() => setEditing((v) => !v)}>
          {editing ? "Fermer" : "Modifier la fiche"}
        </Button>
      </div>
      {editing ? (
        <Card>
          <CardContent className="pt-6">
            <VenueForm venue={venue} onDone={() => setEditing(false)} />
          </CardContent>
        </Card>
      ) : null}
      <section aria-labelledby={`activite-${venue.slug}`} className="space-y-3">
        <h3 id={`activite-${venue.slug}`} className="text-xl">
          Activité du mois
        </h3>
        <MonthReport
          path={`venues/${venue.slug}/report`}
          kpis={(r) => [
            { label: "Joueurs accueillis", value: String(r.players) },
            { label: "Revenus des tickets (ta part)", value: euros(r.ticket_revenue_cents ?? 0) },
            { label: "CA indirect estimé", value: euros(r.indirect_revenue_cents ?? 0) },
            { label: "Facture ChessBar", value: euros(r.invoice_amount_cents ?? 0) },
          ]}
        />
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Tournois à valider</CardTitle>
            <CardDescription>Des organisateurs souhaitent jouer chez toi.</CardDescription>
          </CardHeader>
          <CardContent>
            <PendingTournaments venue={venue} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Factures</CardTitle>
            <CardDescription>Nombre de joueurs accueillis × tarif par joueur.</CardDescription>
          </CardHeader>
          <CardContent>
            <Invoices venue={venue} />
          </CardContent>
        </Card>
      </div>
      {venue.status === "active" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Calendrier sur ton site</CardTitle>
            <CardDescription>Copie ce code dans une page de ton site web.</CardDescription>
          </CardHeader>
          <CardContent>
            <textarea
              readOnly
              aria-label="Code d'intégration du calendrier"
              value={widget}
              rows={3}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full rounded-lg border bg-muted p-2 font-mono text-xs"
            />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

export default function VenueSpacePage() {
  const venues = useQuery({ queryKey: ["my-venues"], queryFn: () => api<Venue[]>("venues/mine") });
  const [selected, setSelected] = useState<string | null>(null);
  const current = venues.data?.find((v) => v.slug === selected) ?? venues.data?.[0];

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-12 sm:py-16">
      <PageHeader
        title="Mon bar"
        description="Tournois accueillis, revenus, factures et reversements."
      />
      {venues.isPending ? (
        <LoadingState rows={3} />
      ) : venues.error ? (
        <ErrorState error={venues.error} onRetry={() => venues.refetch()} />
      ) : !current ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">Créer la fiche de mon bar</CardTitle>
            <CardDescription>
              Notre équipe la valide sous 48 h ; elle apparaîtra ensuite sur la carte.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <VenueForm />
          </CardContent>
        </Card>
      ) : (
        <>
          {venues.data.length > 1 ? (
            <nav aria-label="Mes bars" className="flex flex-wrap gap-2">
              {venues.data.map((v) => (
                <Button
                  key={v.slug}
                  variant={v.slug === current.slug ? "default" : "outline"}
                  aria-pressed={v.slug === current.slug}
                  onClick={() => setSelected(v.slug)}
                >
                  {v.name}
                </Button>
              ))}
            </nav>
          ) : null}
          <VenuePanel venue={current} />
          <Suspense fallback={<LoadingState rows={1} />}>
            <ConnectCard />
          </Suspense>
        </>
      )}
    </div>
  );
}
