"use client";

import { useQuery } from "@tanstack/react-query";
import { BookOpenIcon } from "lucide-react";
import Link from "next/link";

import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { api, type Paginated } from "@/lib/api";
import { euros, plural } from "@/lib/format";
import { type CourseLevel, type CourseSummary, LEVEL_LABELS } from "@/lib/types";

const ORDER: CourseLevel[] = ["beginner", "intermediate", "advanced"];
const INTROS: Record<CourseLevel, string> = {
  beginner: "Les règles, les ouvertures de base et les premiers réflexes tactiques.",
  intermediate: "Plans de milieu de partie, finales essentielles et calcul.",
  advanced: "Préparation d'ouvertures, finales techniques et stratégie profonde.",
};

export function CourseCard({ course }: { course: CourseSummary }) {
  return (
    <Link
      href={`/academie/${course.slug}`}
      className="group flex h-full surface-interactive flex-col gap-2 rounded-xl p-5"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-heading text-xl leading-snug transition-colors group-hover:text-brass">
          {course.title}
        </h3>
        <Badge variant="outline">
          {course.price_cents ? euros(course.price_cents) : "Gratuit"}
        </Badge>
      </div>
      {course.summary ? (
        <p className="text-sm leading-relaxed text-muted-foreground">{course.summary}</p>
      ) : null}
      <p className="mt-auto flex items-center gap-2 pt-2 text-sm text-muted-foreground">
        <BookOpenIcon className="size-4" aria-hidden />
        {plural(course.lessons_count, "leçon")} · par {course.coach_name}
      </p>
    </Link>
  );
}

/** Catalogue regroupé par sections d'apprentissage (niveaux). */
export function Catalog() {
  const courses = useQuery({
    queryKey: ["courses"],
    queryFn: () => api<Paginated<CourseSummary>>("academy/courses?page_size=100"),
  });
  if (courses.isPending) return <LoadingState rows={4} label="Chargement des cours" />;
  if (courses.error) return <ErrorState error={courses.error} onRetry={() => courses.refetch()} />;
  if (!courses.data.results.length) {
    return (
      <EmptyState
        title="Les premiers cours arrivent bientôt"
        description="Nos formateurs préparent leurs leçons."
      />
    );
  }
  return (
    <div className="space-y-10">
      {ORDER.map((level) => {
        const items = courses.data.results.filter((c) => c.level === level);
        if (!items.length) return null;
        return (
          <section key={level} aria-labelledby={`niveau-${level}`} className="space-y-5">
            <div className="space-y-1.5">
              <h2 id={`niveau-${level}`} className="text-2xl sm:text-3xl">
                {LEVEL_LABELS[level]}
              </h2>
              <p className="text-muted-foreground">{INTROS[level]}</p>
            </div>
            <ul className="reveal-stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((course) => (
                <li key={course.slug} className="reveal">
                  <CourseCard course={course} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
