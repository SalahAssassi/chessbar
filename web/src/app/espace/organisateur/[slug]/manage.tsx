"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { use } from "react";
import { toast } from "sonner";

import { ErrorState, LoadingState, PageHeader } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, ApiError } from "@/lib/api";
import { formatDateTime, plural } from "@/lib/format";
import { type Round, TOURNAMENT_STATUS_LABELS, type Tournament } from "@/lib/types";

import { LiveResults } from "../../../tournois/[slug]/live";

const RESULTS = [
  { value: "1-0", label: "1 – 0" },
  { value: "1/2-1/2", label: "½ – ½" },
  { value: "0-1", label: "0 – 1" },
] as const;

function ResultEntry({ tournament }: { tournament: Tournament }) {
  const client = useQueryClient();
  const rounds = useQuery({
    queryKey: ["rounds", tournament.slug],
    queryFn: () => api<Round[]>(`tournaments/${tournament.slug}/rounds`),
  });
  const refresh = () => {
    client.invalidateQueries({ queryKey: ["rounds", tournament.slug] });
    client.invalidateQueries({ queryKey: ["standings", tournament.slug] });
    client.invalidateQueries({ queryKey: ["manage", tournament.slug] });
  };
  const record = useMutation({
    mutationFn: ({ game, result }: { game: number; result: string }) =>
      api(`tournaments/${tournament.slug}/games/${game}/result`, {
        method: "POST",
        json: { result },
      }),
    onSuccess: refresh,
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Résultat non enregistré."),
  });
  const nextRound = useMutation({
    mutationFn: () => api(`tournaments/${tournament.slug}/next-round`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Nouvelle ronde générée.");
      refresh();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Ronde impossible à générer."),
  });

  if (rounds.isPending) return <LoadingState rows={2} />;
  if (rounds.error) return <ErrorState error={rounds.error} onRetry={() => rounds.refetch()} />;
  const last = rounds.data[rounds.data.length - 1];
  const canContinue =
    tournament.format === "swiss" &&
    last?.is_complete &&
    rounds.data.length < tournament.swiss_rounds;

  return (
    <div className="space-y-4">
      {rounds.data.map((round) => (
        <div key={round.number} className="rounded-xl surface">
          <h3 className="border-b px-4 py-2 font-heading text-lg">
            Ronde {round.number} {round.is_complete ? "✓" : ""}
          </h3>
          <ul className="divide-y text-sm">
            {round.games.map((game) => (
              <li
                key={game.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2"
              >
                <span>
                  <span className="text-muted-foreground">T{game.board} · </span>
                  {game.white_name} — {game.black_name ?? "exempt"}
                </span>
                {game.black_name ? (
                  <span
                    role="group"
                    aria-label={`Résultat table ${game.board}`}
                    className="flex gap-1"
                  >
                    {RESULTS.map((r) => (
                      <Button
                        key={r.value}
                        size="sm"
                        variant={game.result === r.value ? "default" : "outline"}
                        aria-pressed={game.result === r.value}
                        disabled={record.isPending}
                        onClick={() => record.mutate({ game: game.id, result: r.value })}
                      >
                        {r.label}
                      </Button>
                    ))}
                  </span>
                ) : (
                  <Badge variant="secondary">1 point</Badge>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {canContinue ? (
        <Button disabled={nextRound.isPending} onClick={() => nextRound.mutate()}>
          Générer la ronde {rounds.data.length + 1}
        </Button>
      ) : null}
    </div>
  );
}

export function ManageTournament({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const client = useQueryClient();
  const tournament = useQuery({
    queryKey: ["manage", slug],
    queryFn: () => api<Tournament>(`tournaments/${slug}`),
  });
  const act = useMutation({
    mutationFn: async (kind: "publish" | "start" | "cancel") => {
      if (kind === "publish") {
        return api(`tournaments/${slug}`, { method: "PATCH", json: { status: "published" } });
      }
      if (kind === "cancel") return api(`tournaments/${slug}`, { method: "DELETE" });
      return api(`tournaments/${slug}/start`, { method: "POST" });
    },
    onSuccess: (_, kind) => {
      toast.success(
        { publish: "Tournoi publié.", start: "Tournoi lancé !", cancel: "Tournoi annulé." }[kind],
      );
      client.invalidateQueries({ queryKey: ["manage", slug] });
      client.invalidateQueries({ queryKey: ["organized"] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Action impossible."),
  });

  if (tournament.isPending) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 sm:py-16">
        <LoadingState rows={4} />
      </div>
    );
  }
  if (tournament.error) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 sm:py-16">
        <ErrorState error={tournament.error} onRetry={() => tournament.refetch()} />
      </div>
    );
  }
  const t = tournament.data;
  const taken = t.max_players - t.spots_left;

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-12 sm:py-16">
      <PageHeader
        title={t.title}
        description={`${formatDateTime(t.starts_at)} · ${t.venue.name}, ${t.venue.city}`}
        actions={
          <Link href={`/tournois/${t.slug}`} className={buttonVariants({ variant: "outline" })}>
            Voir la page publique
          </Link>
        }
      />
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-3 text-lg">
            <Badge>{TOURNAMENT_STATUS_LABELS[t.status]}</Badge>
            <span className="font-normal text-muted-foreground">
              {plural(taken, "inscrit")} sur {t.max_players}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {t.status === "draft" && !t.venue_approved ? (
            <p className="text-sm text-muted-foreground">
              En attente de l&apos;accord du bar : tu pourras publier dès qu&apos;il aura accepté.
            </p>
          ) : null}
          {t.status === "draft" && t.venue_approved ? (
            <Button disabled={act.isPending} onClick={() => act.mutate("publish")}>
              Publier (ouvrir les inscriptions)
            </Button>
          ) : null}
          {t.status === "published" ? (
            <Button
              disabled={act.isPending || taken < 2}
              onClick={() =>
                window.confirm("Lancer le tournoi ? Les inscriptions seront closes.") &&
                act.mutate("start")
              }
            >
              Lancer le tournoi
            </Button>
          ) : null}
          {["draft", "published"].includes(t.status) ? (
            <Button
              variant="destructive"
              disabled={act.isPending}
              onClick={() => window.confirm("Annuler ce tournoi ?") && act.mutate("cancel")}
            >
              Annuler le tournoi
            </Button>
          ) : null}
        </CardContent>
      </Card>
      {t.status === "ongoing" ? (
        <section aria-labelledby="saisie" className="space-y-3">
          <h2 id="saisie" className="text-2xl">
            Saisie des résultats
          </h2>
          <ResultEntry tournament={t} />
        </section>
      ) : null}
      <LiveResults tournament={t} />
    </div>
  );
}
