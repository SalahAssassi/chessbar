import { CalendarIcon, MapPinIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { EmptyState, LoadingState } from "@/components/states";
import { buttonVariants } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { publicApi } from "@/lib/server/public-api";
import type { SeasonFinalDetail } from "@/lib/types";

async function getFinal(id: string) {
  if (!/^\d+$/.test(id)) return null;
  return publicApi<SeasonFinalDetail>(`championships/finals/${id}/`);
}

function finalTitle(final: SeasonFinalDetail) {
  return final.kind === "legends" ? "Tournoi des Légendes" : `Championnat de ${final.city}`;
}

export async function generateMetadata({
  params,
}: PageProps<"/championnats/[id]">): Promise<Metadata> {
  const final = await getFinal((await params).id);
  if (!final) return { title: "Phase finale introuvable" };
  return {
    title: `${finalTitle(final)} — ${final.season_name}`,
    description: `Les joueurs qualifiés pour le ${finalTitle(final)} (${final.season_name}).`,
  };
}

export default function FinalPage({ params }: PageProps<"/championnats/[id]">) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:py-16">
      <Suspense fallback={<LoadingState label="Chargement de la phase finale" />}>
        <FinalDetail params={params} />
      </Suspense>
    </div>
  );
}

async function FinalDetail({ params }: Pick<PageProps<"/championnats/[id]">, "params">) {
  const final = await getFinal((await params).id);
  if (!final) notFound();
  const { tournament } = final;
  const isCity = final.kind === "city_championship";

  return (
    <>
      <nav aria-label="Fil d'Ariane" className="mb-4 text-sm text-muted-foreground">
        <Link href="/championnats" className="hover:text-foreground">
          Phases finales
        </Link>{" "}
        / <span aria-current="page">{finalTitle(final)}</span>
      </nav>
      <header className="mb-8 space-y-3">
        <p className="text-sm text-link">
          {final.kind_label} · {final.season_name}
        </p>
        <h1 className="text-4xl leading-[1.1] sm:text-5xl">{finalTitle(final)}</h1>
        <ul className="grid gap-2 text-muted-foreground sm:grid-cols-2">
          <li className="flex items-center gap-2">
            <CalendarIcon className="size-4" aria-hidden />
            {formatDateTime(tournament.starts_at)}
          </li>
          <li className="flex items-center gap-2">
            <MapPinIcon className="size-4" aria-hidden />
            {tournament.venue_name}, {tournament.venue_city}
          </li>
        </ul>
        {final.winner ? (
          <p className="text-lg">
            Vainqueur :{" "}
            <Link href={`/joueurs/${final.winner.public_id}`} className="text-link underline">
              {final.winner.name}
            </Link>
          </p>
        ) : null}
        <Link href={`/tournois/${tournament.slug}`} className={buttonVariants()}>
          {tournament.status === "published" ? "Voir le tournoi et réserver" : "Voir le tournoi"}
        </Link>
      </header>

      <section aria-labelledby="qualifies" className="space-y-4">
        <h2 id="qualifies" className="text-2xl">
          Qualifiés
        </h2>
        {final.qualifications.length === 0 ? (
          <EmptyState title="Aucun qualifié" />
        ) : (
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-sm">
              <caption className="sr-only">Joueurs qualifiés pour {finalTitle(final)}</caption>
              <thead className="bg-muted/50 text-left">
                <tr>
                  {isCity ? <th className="px-4 py-2 font-medium">Rang</th> : null}
                  <th className="px-4 py-2 font-medium">Joueur</th>
                  <th className="px-4 py-2 font-medium">{isCity ? "Elo" : "Qualification"}</th>
                  {isCity ? null : <th className="px-4 py-2 font-medium">Elo</th>}
                </tr>
              </thead>
              <tbody>
                {final.qualifications.map((q) => (
                  <tr key={q.player.public_id} className="border-t">
                    {isCity ? <td className="px-4 py-2 tabular-nums">{q.rank}</td> : null}
                    <td className="px-4 py-2">
                      <Link href={`/joueurs/${q.player.public_id}`} className="hover:underline">
                        {q.player.name}
                      </Link>
                    </td>
                    {isCity ? null : (
                      <td className="px-4 py-2 text-muted-foreground">
                        {q.venue_name ? `${q.reason_label} · ${q.venue_name}` : q.reason_label}
                      </td>
                    )}
                    <td className="px-4 py-2 tabular-nums">{q.rating}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
