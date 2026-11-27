"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2Icon, LandmarkIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";

import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api, ApiError } from "@/lib/api";
import { goToStripe } from "@/lib/stripe";
import type { ConnectStatus } from "@/lib/types";

/** Bar ou formateur : compte Stripe Connect pour recevoir sa part des ventes. */
export function ConnectCard() {
  const params = useSearchParams();
  const status = useQuery({
    queryKey: ["connect-status"],
    queryFn: () => api<ConnectStatus>("payments/connect"),
    // Au retour de Stripe, l'activation arrive par webhook : on revérifie quelques fois
    refetchInterval: (q) =>
      params.get("onboarding") === "termine" && !q.state.data?.payouts_enabled ? 5000 : false,
  });
  const onboard = useMutation({
    mutationFn: async () => {
      const res = await api<{ onboarding_url: string }>("payments/connect", { method: "POST" });
      goToStripe(res.onboarding_url);
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Stripe est indisponible."),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <LandmarkIcon className="size-5 text-brass" aria-hidden /> Reversements
        </CardTitle>
        <CardDescription>
          Ta part de chaque vente est versée automatiquement sur ton compte bancaire via Stripe.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {status.isPending ? (
          <LoadingState rows={1} />
        ) : status.error ? (
          <ErrorState error={status.error} onRetry={() => status.refetch()} />
        ) : status.data.payouts_enabled ? (
          <p className="flex items-center gap-2 font-medium text-success">
            <CheckCircle2Icon className="size-5" aria-hidden /> Compte actif : les reversements sont
            envoyés automatiquement.
          </p>
        ) : (
          <>
            <p className="text-muted-foreground">
              {status.data.has_account
                ? "Ton inscription Stripe n'est pas terminée : les reversements sont en attente."
                : "Crée ton compte Stripe (5 minutes) pour recevoir tes reversements."}
            </p>
            <Button disabled={onboard.isPending} onClick={() => onboard.mutate()}>
              {status.data.has_account
                ? "Terminer mon inscription Stripe"
                : "Activer les reversements"}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
