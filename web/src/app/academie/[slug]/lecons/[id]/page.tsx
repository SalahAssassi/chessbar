import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingState } from "@/components/states";

import { LessonView } from "./lesson-view";

export const metadata: Metadata = { title: "Leçon", robots: { index: false } };

export default function LessonPage({ params }: PageProps<"/academie/[slug]/lecons/[id]">) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:py-16">
      <Suspense fallback={<LoadingState rows={4} label="Chargement de la leçon" />}>
        <LessonView params={params} />
      </Suspense>
    </div>
  );
}
