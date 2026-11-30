import { Suspense } from "react";

import { LoadingState } from "@/components/states";

import { CourseEditor } from "./course-editor";

export default function CourseEditorPage({ params }: PageProps<"/espace/formateur/[slug]">) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:py-16">
      <Suspense fallback={<LoadingState rows={4} />}>
        <CourseEditor params={params} />
      </Suspense>
    </div>
  );
}
