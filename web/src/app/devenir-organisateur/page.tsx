import type { Metadata } from "next";

import { PageHeader } from "@/components/states";

import { ApplicationForm } from "./application-form";

export const metadata: Metadata = {
  title: "Devenir organisateur",
  description: "Organise des tournois d'échecs ChessBar dans ta ville : franchise ou ambassadeur.",
};

export default function BecomeOrganizerPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
      <PageHeader
        title="Devenir organisateur"
        description="Franchise ou ambassadeur : organise des tournois dans les bars de ta ville, avec nos outils d'appariement, de paiement et de classement."
      />
      <ApplicationForm />
    </div>
  );
}
