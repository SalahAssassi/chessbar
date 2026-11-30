import type { Metadata } from "next";

import { PageHeader } from "@/components/states";

import { Catalog } from "./catalog";

export const metadata: Metadata = {
  title: "Académie : cours d'échecs en vidéo",
  description: "Des cours d'échecs en vidéo avec supports PDF et positions à rejouer, par niveau.",
};

export default function AcademyPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
      <PageHeader
        title="Académie"
        description="Vidéos, supports PDF et positions à rejouer sur l'échiquier : progresse à ton rythme."
      />
      <Catalog />
    </div>
  );
}
