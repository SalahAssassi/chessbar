import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { publicApi } from "@/lib/server/public-api";
import { type CourseDetail, LEVEL_LABELS } from "@/lib/types";

import { CourseAccess } from "./course-access";

async function getCourse(slug: string) {
  if (!/^[\w-]+$/.test(slug)) return null;
  return publicApi<CourseDetail>(`academy/courses/${slug}/`);
}

export async function generateMetadata({
  params,
}: PageProps<"/academie/[slug]">): Promise<Metadata> {
  const course = await getCourse((await params).slug);
  if (!course) return { title: "Cours introuvable" };
  return { title: `${course.title} — cours d'échecs`, description: course.summary || undefined };
}

async function CourseHeader({ params }: Pick<PageProps<"/academie/[slug]">, "params">) {
  const { slug } = await params;
  const course = await getCourse(slug);
  if (!course) notFound();
  return (
    <>
      <header className="space-y-3">
        <Badge variant="outline">{LEVEL_LABELS[course.level]}</Badge>
        <h1 className="text-4xl leading-[1.1] sm:text-5xl">{course.title}</h1>
        <p className="text-muted-foreground">Par {course.coach_name}</p>
        {course.description ? (
          <p className="max-w-prose whitespace-pre-line">{course.description}</p>
        ) : course.summary ? (
          <p className="max-w-prose">{course.summary}</p>
        ) : null}
      </header>
      <CourseAccess slug={slug} />
    </>
  );
}

export default function CoursePage({ params }: PageProps<"/academie/[slug]">) {
  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-12 sm:py-16">
      <Suspense fallback={<LoadingState rows={4} label="Chargement du cours" />}>
        <CourseHeader params={params} />
      </Suspense>
    </div>
  );
}
