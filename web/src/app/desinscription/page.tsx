import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/states";
import { Skeleton } from "@/components/ui/skeleton";

import { Unsubscribe } from "./unsubscribe";

export const metadata: Metadata = { title: "Désinscription", robots: { index: false } };

export default function UnsubscribePage() {
  return (
    <div className="mx-auto max-w-xl px-4 py-16">
      <PageHeader title="Se désinscrire des actualités" />
      <Suspense fallback={<Skeleton className="h-24 w-full" />}>
        <Unsubscribe />
      </Suspense>
    </div>
  );
}
