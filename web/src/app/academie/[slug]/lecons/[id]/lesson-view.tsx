"use client";

import { useQuery } from "@tanstack/react-query";
import { DownloadIcon } from "lucide-react";
import Link from "next/link";
import { use } from "react";

import { PositionBoard } from "@/components/academy/position-board";
import { ErrorState, LoadingState } from "@/components/states";
import { buttonVariants } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api";
import type { LessonContent } from "@/lib/types";

/** Les liens vidéo et PDF sont signés et temporaires : on les recharge régulièrement. */
const SIGNED_LINK_REFRESH = 8 * 60 * 1000;

export function LessonView({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = use(params);
  const lesson = useQuery({
    queryKey: ["lesson", id],
    queryFn: () => api<LessonContent>(`academy/lessons/${Number(id)}`),
    refetchInterval: SIGNED_LINK_REFRESH,
    refetchOnWindowFocus: false, // ne pas recharger la vidéo à chaque retour sur l'onglet
  });

  if (lesson.isPending) return <LoadingState rows={4} label="Chargement de la leçon" />;
  if (lesson.error) {
    const locked = lesson.error instanceof ApiError && [401, 403].includes(lesson.error.status);
    return locked ? (
      <div className="space-y-4 text-center">
        <p>{lesson.error.message}</p>
        <Link href={`/academie/${slug}`} className={buttonVariants()}>
          Voir le cours
        </Link>
      </div>
    ) : (
      <ErrorState error={lesson.error} onRetry={() => lesson.refetch()} />
    );
  }
  const l = lesson.data;

  return (
    <article className="space-y-8">
      <header className="space-y-2">
        <nav aria-label="Fil d'Ariane" className="text-sm text-muted-foreground">
          <Link href="/academie" className="hover:text-foreground">
            Académie
          </Link>{" "}
          /{" "}
          <Link href={`/academie/${slug}`} className="hover:text-foreground">
            Cours
          </Link>
        </nav>
        <h1 className="text-4xl leading-[1.1] sm:text-5xl">{l.title}</h1>
      </header>

      {l.video_url ? (
        <div className="aspect-video overflow-hidden rounded-xl border bg-black">
          <iframe
            src={l.video_url}
            title={`Vidéo : ${l.title}`}
            className="size-full"
            allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        </div>
      ) : null}

      {l.objectives ? (
        <section aria-labelledby="objectifs" className="space-y-2">
          <h2 id="objectifs" className="text-2xl">
            Objectifs
          </h2>
          <p className="whitespace-pre-line">{l.objectives}</p>
        </section>
      ) : null}

      {l.fen_positions.length ? (
        <section aria-labelledby="positions" className="space-y-3">
          <h2 id="positions" className="text-2xl">
            Positions à étudier
          </h2>
          <PositionBoard positions={l.fen_positions} />
        </section>
      ) : null}

      {l.comments ? (
        <section aria-labelledby="commentaires" className="space-y-2">
          <h2 id="commentaires" className="text-2xl">
            Commentaires du formateur
          </h2>
          <p className="whitespace-pre-line">{l.comments}</p>
        </section>
      ) : null}

      {l.pdf_url ? (
        <a href={l.pdf_url} className={buttonVariants({ variant: "outline" })}>
          <DownloadIcon aria-hidden /> Télécharger le support PDF
        </a>
      ) : null}
    </article>
  );
}
