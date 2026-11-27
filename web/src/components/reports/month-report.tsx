"use client";

import { useQuery } from "@tanstack/react-query";
import { DownloadIcon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { euros, formatDate, monthValue } from "@/lib/format";
import type { VenueReport } from "@/lib/types";

const noSubscribe = () => () => {};

type Kpi = { label: string; value: string };

/**
 * Rapport du mois (bar ou organisateur) : indicateurs, détail par tournoi, exports.
 * `path` = route de l'API sans paramètres, ex. « venues/le-fou/report ».
 */
export function MonthReport({
  path,
  kpis,
}: {
  path: string;
  kpis: (report: VenueReport) => Kpi[];
}) {
  // Le mois courant n'est lu que dans le navigateur (pas pendant le pré-rendu)
  const current = useSyncExternalStore(
    noSubscribe,
    () => monthValue(new Date()),
    () => "",
  );
  const [chosen, setMonth] = useState<string>();
  const month = chosen ?? current;
  const report = useQuery({
    queryKey: ["report", path, month],
    queryFn: () => api<VenueReport>(`${path}?month=${month}`),
    enabled: Boolean(month),
    placeholderData: (previous) => previous,
  });
  const download = (format: "csv" | "pdf") =>
    `/api/backend/${path}?month=${month}&export=${format}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor={`mois-${path}`}>Mois</Label>
          <Input
            id={`mois-${path}`}
            type="month"
            value={month}
            onChange={(e) => e.target.value && setMonth(e.target.value)}
            className="w-44"
          />
        </div>
        <a href={download("csv")} className={buttonVariants({ variant: "outline" })} download>
          <DownloadIcon aria-hidden /> CSV
        </a>
        <a href={download("pdf")} className={buttonVariants({ variant: "outline" })} download>
          <DownloadIcon aria-hidden /> PDF
        </a>
      </div>
      {report.isPending ? (
        <LoadingState rows={2} />
      ) : report.error ? (
        <ErrorState error={report.error} onRetry={() => report.refetch()} />
      ) : (
        <>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {kpis(report.data).map((kpi) => (
              <div key={kpi.label} className="rounded-xl border bg-card p-4">
                <dt className="text-sm text-muted-foreground">{kpi.label}</dt>
                <dd className="font-heading text-2xl tabular-nums">{kpi.value}</dd>
              </div>
            ))}
          </dl>
          {report.data.tournaments.length ? (
            <div className="overflow-x-auto rounded-xl border bg-card">
              <table className="w-full text-sm">
                <caption className="sr-only">Tournois de {report.data.month_label}</caption>
                <thead className="bg-muted/50 text-left">
                  <tr>
                    <th scope="col" className="px-3 py-2">
                      Tournoi
                    </th>
                    <th scope="col" className="px-3 py-2">
                      Date
                    </th>
                    <th scope="col" className="px-3 py-2 text-right">
                      Joueurs
                    </th>
                    <th scope="col" className="px-3 py-2 text-right">
                      Remplissage
                    </th>
                    <th scope="col" className="px-3 py-2 text-right">
                      CA tickets
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {report.data.tournaments.map((row) => (
                    <tr key={row.slug} className="border-t">
                      <th scope="row" className="px-3 py-2 text-left font-normal">
                        {row.tournament}
                      </th>
                      <td className="px-3 py-2">{formatDate(row.starts_at)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {row.players} / {row.capacity}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {String(row.fill_rate).replace(".", ",")} %
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {euros(row.gross_cents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title={`Aucun tournoi en ${report.data.month_label}`} />
          )}
        </>
      )}
    </div>
  );
}
