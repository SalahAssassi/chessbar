"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2Icon, CreditCardIcon, LoaderIcon, TicketIcon, CrownIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { priceLabel } from "@/components/tournaments/tournament-card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/hooks/use-me";
import { api, ApiError } from "@/lib/api";
import { plural } from "@/lib/format";
import type {
  MyRegistration,
  PaymentMethod,
  SubscriptionStatus,
  Tournament,
  Wallet,
} from "@/lib/types";

const METHOD_LABELS: Record<PaymentMethod, string> = {
  free: "inscription gratuite",
  card: "paiement par carte",
  ticket: "un ticket de ton solde",
  subscription: "ton abonnement",
};

const STATUS_MESSAGES: Partial<Record<Tournament["status"], string>> = {
  ongoing: "Le tournoi a commencé : les inscriptions sont closes.",
  finished: "Ce tournoi est terminé.",
  cancelled: "Ce tournoi a été annulé.",
  draft: "Ce tournoi n'est pas encore ouvert aux inscriptions.",
};

/** Seule une redirection vers Stripe Checkout est acceptée. */
export function isStripeCheckout(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "checkout.stripe.com";
  } catch {
    return false;
  }
}

function useRegistration(slug: string, enabled: boolean, waitingPayment: boolean) {
  return useQuery({
    queryKey: ["my-registration", slug],
    enabled,
    queryFn: async () => {
      try {
        return await api<MyRegistration>(`tournaments/${slug}/my-registration`);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
    // Retour de Stripe : on attend la confirmation du webhook
    refetchInterval: (query) =>
      waitingPayment && query.state.data?.status === "pending_payment" ? 2000 : false,
  });
}

export function Booking({ tournament }: { tournament: Tournament }) {
  const params = useSearchParams();
  const router = useRouter();
  const client = useQueryClient();
  const { data: me, isPending: meLoading } = useMe();
  const returning = params.get("paiement");
  const paid = tournament.ticket_price_cents > 0;
  const registration = useRegistration(tournament.slug, Boolean(me), returning === "ok");
  const wallet = useQuery({
    queryKey: ["wallet"],
    enabled: Boolean(me) && paid,
    queryFn: () => api<Wallet>("ticketing/wallet"),
  });
  const subscription = useQuery({
    queryKey: ["subscription"],
    enabled: Boolean(me) && paid,
    queryFn: () => api<SubscriptionStatus>("ticketing/subscription"),
  });

  const announced = useRef(false);
  useEffect(() => {
    if (announced.current || !returning) return;
    announced.current = true;
    if (returning === "ok") toast.success("Paiement reçu : nous confirmons ta place…");
    if (returning === "annule") toast.info("Paiement annulé : ta place n'est pas réservée.");
  }, [returning]);

  const refresh = () => {
    client.invalidateQueries({ queryKey: ["my-registration", tournament.slug] });
    client.invalidateQueries({ queryKey: ["wallet"] });
    client.invalidateQueries({ queryKey: ["subscription"] });
    router.refresh(); // places restantes : la fiche est rendue côté serveur
  };

  const action = useMutation({
    mutationFn: async (kind: "free" | "ticket" | "subscription" | "card" | "unregister") => {
      const base = `tournaments/${tournament.slug}`;
      if (kind === "card") {
        const res = await api<{ checkout_url: string }>(`${base}/checkout`, { method: "POST" });
        if (!isStripeCheckout(res.checkout_url))
          throw new ApiError(0, "Lien de paiement invalide.");
        window.location.assign(res.checkout_url);
        return "redirect";
      }
      const path = {
        free: "register",
        ticket: "register-with-ticket",
        subscription: "register-with-subscription",
        unregister: "unregister",
      }[kind];
      await api(`${base}/${path}`, { method: "POST" });
      return kind;
    },
    onSuccess: (kind) => {
      if (kind === "redirect") return;
      toast.success(kind === "unregister" ? "Tu es désinscrit." : "Ta place est réservée !");
      refresh();
    },
    onError: (error) =>
      toast.error(error instanceof ApiError ? error.message : "Action impossible."),
  });

  const statusMessage = STATUS_MESSAGES[tournament.status];
  const reg = registration.data;
  const busy = action.isPending;

  let body: React.ReactNode;
  if (meLoading || (me && registration.isPending)) {
    body = <Skeleton className="h-24 w-full" />;
  } else if (reg?.status === "confirmed") {
    body = (
      <div className="space-y-3">
        <p className="flex items-center gap-2 font-medium text-success">
          <CheckCircle2Icon className="size-5" aria-hidden /> Tu es inscrit
        </p>
        <p className="text-sm text-muted-foreground">
          Réservé avec {METHOD_LABELS[reg.payment_method]}.
        </p>
        {tournament.status === "published" ? (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              const warning =
                reg.payment_method === "card"
                  ? "Ta place sera libérée. Le remboursement est étudié par notre équipe. Continuer ?"
                  : "Confirmer la désinscription ?";
              if (window.confirm(warning)) action.mutate("unregister");
            }}
          >
            Me désinscrire
          </Button>
        ) : null}
      </div>
    );
  } else if (reg?.status === "pending_payment") {
    body = (
      <div className="space-y-3" aria-live="polite">
        <p className="flex items-center gap-2">
          <LoaderIcon className="size-5 animate-spin" aria-hidden />
          Paiement en cours de confirmation…
        </p>
        {returning !== "ok" ? (
          <Button disabled={busy} onClick={() => action.mutate("card")}>
            Reprendre le paiement
          </Button>
        ) : null}
      </div>
    );
  } else if (statusMessage) {
    body = <p className="text-muted-foreground">{statusMessage}</p>;
  } else if (!tournament.registration_open) {
    body = (
      <p className="text-muted-foreground">
        {tournament.spots_left === 0 ? "Ce tournoi est complet." : "Les inscriptions sont fermées."}
      </p>
    );
  } else if (!me) {
    body = (
      <Link
        href={`/connexion?suivant=${encodeURIComponent(`/tournois/${tournament.slug}`)}`}
        className={buttonVariants({ size: "lg", className: "w-full" })}
      >
        Me connecter pour réserver
      </Link>
    );
  } else if (!paid) {
    body = (
      <Button size="lg" className="w-full" disabled={busy} onClick={() => action.mutate("free")}>
        Réserver ma place (gratuit)
      </Button>
    );
  } else {
    const tickets = wallet.data?.balance ?? 0;
    const remaining = subscription.data?.subscription ? subscription.data.remaining_this_month : 0;
    body = (
      <div className="space-y-2">
        <Button size="lg" className="w-full" disabled={busy} onClick={() => action.mutate("card")}>
          <CreditCardIcon aria-hidden /> Payer {priceLabel(tournament.ticket_price_cents)} par carte
        </Button>
        {tickets > 0 ? (
          <Button
            size="lg"
            variant="outline"
            className="w-full"
            disabled={busy}
            onClick={() => action.mutate("ticket")}
          >
            <TicketIcon aria-hidden /> Utiliser un ticket ({plural(tickets, "restant")})
          </Button>
        ) : null}
        {remaining > 0 ? (
          <Button
            size="lg"
            variant="outline"
            className="w-full"
            disabled={busy}
            onClick={() => action.mutate("subscription")}
          >
            <CrownIcon aria-hidden /> Inclus dans mon abonnement ({remaining} ce mois-ci)
          </Button>
        ) : null}
        {!tickets && !remaining ? (
          <p className="pt-1 text-center text-xs text-muted-foreground">
            Joueur régulier ?{" "}
            <Link href="/tarifs" className="text-link underline">
              Packs de tickets et abonnements
            </Link>
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-baseline justify-between gap-2">
          <span className="font-heading text-2xl">{priceLabel(tournament.ticket_price_cents)}</span>
          {tournament.status === "published" ? (
            <span className="text-sm font-normal text-muted-foreground">
              {tournament.spots_left === 0
                ? "Complet"
                : `${plural(tournament.spots_left, "place")} sur ${tournament.max_players}`}
            </span>
          ) : null}
        </CardTitle>
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  );
}
