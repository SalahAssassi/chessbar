"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckIcon, LoaderIcon } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { toast } from "sonner";

import { ErrorState } from "@/components/states";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/hooks/use-me";
import { api, ApiError } from "@/lib/api";
import { euros } from "@/lib/format";
import { goToStripe } from "@/lib/stripe";
import type { Plan, TicketPack } from "@/lib/types";

/** Emplacements à la taille des cartes : rien ne saute quand les offres arrivent. */
function CardsSkeleton({ height, label }: { height: string; label: string }) {
  return (
    <div role="status" aria-live="polite" className="grid gap-4 md:grid-cols-2">
      <span className="sr-only">{label}</span>
      <Skeleton className={`${height} rounded-xl`} />
      <Skeleton className={`${height} rounded-xl`} />
    </div>
  );
}

function BuyButton({ path, label, featured }: { path: string; label: string; featured?: boolean }) {
  const { data: me } = useMe();
  const checkout = useMutation({
    mutationFn: async () => {
      const res = await api<{ checkout_url: string }>(path, { method: "POST" });
      goToStripe(res.checkout_url);
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Paiement indisponible."),
  });
  if (!me) {
    return (
      <Link
        href="/connexion?suivant=/tarifs"
        className={buttonVariants({
          variant: featured ? "default" : "outline",
          className: "w-full",
        })}
      >
        Me connecter pour acheter
      </Link>
    );
  }
  return (
    <Button
      className="w-full"
      variant={featured ? "default" : "outline"}
      disabled={checkout.isPending}
      onClick={() => checkout.mutate()}
    >
      {checkout.isPending ? (
        <>
          <LoaderIcon className="animate-spin" aria-hidden /> Redirection vers le paiement…
        </>
      ) : (
        label
      )}
    </Button>
  );
}

/** Retour de Stripe (?paiement=ok) : seul ce petit composant lit l'URL, donc attend Suspense. */
function PaymentNotice() {
  const params = useSearchParams();
  const announced = useRef(false);
  useEffect(() => {
    if (announced.current) return;
    announced.current = true;
    if (params.get("paiement") === "ok")
      toast.success("Merci ! Ton achat est en cours de validation.");
  }, [params]);
  return null;
}

export function Pricing() {
  const packs = useQuery({
    queryKey: ["packs"],
    queryFn: () => api<TicketPack[]>("ticketing/packs"),
  });
  const plans = useQuery({ queryKey: ["plans"], queryFn: () => api<Plan[]>("ticketing/plans") });

  return (
    <div className="space-y-12">
      <Suspense fallback={null}>
        <PaymentNotice />
      </Suspense>
      <section aria-labelledby="abonnements" className="space-y-4">
        <h2 id="abonnements" className="text-3xl">
          Abonnements
        </h2>
        {plans.isPending ? (
          <CardsSkeleton height="h-[281px]" label="Chargement des abonnements" />
        ) : plans.error ? (
          <ErrorState error={plans.error} onRetry={() => plans.refetch()} />
        ) : (
          <ul className="reveal-stagger grid gap-4 md:grid-cols-2">
            {plans.data.map((plan, i) => (
              <li key={plan.id} className="reveal">
                <Card
                  className={
                    i === plans.data.length - 1
                      ? "shadow-(--shadow-lift) ring-2 ring-brass/70"
                      : undefined
                  }
                >
                  <CardHeader>
                    <CardTitle className="font-heading text-2xl">{plan.name}</CardTitle>
                    <CardDescription>
                      {plan.months > 1
                        ? `${euros(plan.price_cents)} tous les ${plan.months} mois`
                        : "Sans engagement, résiliable à tout moment"}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <p>
                      <span className="font-heading text-4xl">
                        {euros(plan.monthly_price_cents)}
                      </span>
                      <span className="text-muted-foreground"> / mois</span>
                    </p>
                    <ul className="space-y-1 text-sm">
                      {[
                        `${plan.tournaments_per_month} tournois inclus chaque mois`,
                        "Renouvellement automatique le 1er du mois",
                        "Premier mois au prorata",
                      ].map((f) => (
                        <li key={f} className="flex gap-2">
                          <CheckIcon className="size-4 text-success" aria-hidden /> {f}
                        </li>
                      ))}
                    </ul>
                    <BuyButton
                      path={`ticketing/plans/${plan.id}/checkout`}
                      label="M'abonner"
                      featured={i === plans.data.length - 1}
                    />
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="packs" className="space-y-4">
        <h2 id="packs" className="text-3xl">
          Packs de tickets
        </h2>
        <p className="text-muted-foreground">
          Un ticket = une inscription à un tournoi payant. Le 11e ticket est offert après 10
          achetés.
        </p>
        {packs.isPending ? (
          <CardsSkeleton height="h-[197px]" label="Chargement des packs" />
        ) : packs.error ? (
          <ErrorState error={packs.error} onRetry={() => packs.refetch()} />
        ) : (
          <ul className="reveal-stagger grid gap-4 md:grid-cols-2">
            {packs.data.map((pack) => (
              <li key={pack.id} className="reveal">
                <Card>
                  <CardHeader>
                    <CardTitle className="font-heading text-2xl">{pack.tickets} tickets</CardTitle>
                    <CardDescription>
                      Soit {euros(pack.unit_price_cents)} le tournoi, +{" "}
                      {Math.floor(pack.tickets / 10)} offert{pack.tickets >= 20 ? "s" : ""}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <p className="font-heading text-4xl">{euros(pack.price_cents)}</p>
                    <BuyButton
                      path={`ticketing/packs/${pack.id}/checkout`}
                      label="Acheter ce pack"
                    />
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
