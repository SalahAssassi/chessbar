import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthCard } from "@/components/layout/auth-card";
import { Skeleton } from "@/components/ui/skeleton";

import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Inscription" };

export default function RegisterPage() {
  return (
    <AuthCard
      title="Créer un compte"
      description="Inscris-toi en une minute pour réserver ta place au prochain tournoi."
    >
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <RegisterForm />
      </Suspense>
    </AuthCard>
  );
}
