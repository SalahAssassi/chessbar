"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2Icon, CreditCardIcon, LoaderIcon, TicketIcon, CrownIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { priceLabel } from "@/components/tournaments/tournament-card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/hooks/use-me";
import { api, ApiError, type Paginated } from "@/lib/api";
import { plural } from "@/lib/format";
import { goToStripe } from "@/lib/stripe";
import type {
  MyQualification,
  MyRegistration,
  PaymentMethod,
  SubscriptionStatus,
  Tournament,
  Wallet,
} from "@/lib/types";
import { cn } from "@/lib/utils";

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

/** Contenu d'un bouton pendant l'action : sablier qui tourne et libellé explicite. */
function Busy({
  when,
  label,
  children,
}: {
  when: boolean;
  label: string;
  children: React.ReactNode;
}) {
  if (!when) return children;
  return (
    <>
      <LoaderIcon className="animate-spin" aria-hidden /> {label}
    </>
  );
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
  const restricted = tournament.final !== null;
  // Phase finale : seuls les qualifiés réservent ; le tenant du titre des Légendes joue gratis
  const qualification = useQuery({
    queryKey: ["my-qualification", tournament.slug],
    enabled: Boolean(me) && restricted,
    queryFn: async () => {
      const page = await api<Paginated<MyQualification>>(
        `championships/finals/mine?tournament=${encodeURIComponent(tournament.slug)}`,
      );
      return page.results[0] ?? null;
    },
  });
  const freeEntry = qualification.data?.free_entry ?? false;
  const paid = tournament.ticket_price_cents > 0 && !freeEntry;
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

  // Place tout juste réservée : la confirmation apparaît avec une petite animation
  const [justBooked, setJustBooked] = useState(false);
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
        goToStripe(res.checkout_url);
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
      setJustBooked(kind !== "unregister");
      toast.success(kind === "unregister" ? "Tu es désinscrit." : "Ta place est réservée !");
      refresh();
    },
    onError: (error) =>
      toast.error(error instanceof ApiError ? error.message : "Action impossible."),
  });

  const statusMessage = STATUS_MESSAGES[tournament.status];
  const reg = registration.data;
  const busy = action.isPending;
  const pending = action.isPending ? action.variables : undefined;

  let body: React.ReactNode;
  if (
    meLoading ||
    (me && registration.isPending) ||
    (me && restricted && qualification.isPending)
  ) {
    body = <Skeleton className="h-24 w-full" />;
  } else if (reg?.status === "confirmed") {
    body = (
      <div
        className={cn("space-y-3", justBooked && "animate-in duration-300 fade-in-0")}
        aria-live="polite"
      >
        <p className="flex items-center gap-2 font-medium text-success">
          <CheckCircle2Icon className={cn("size-5", justBooked && "animate-pop-in")} aria-hidden />{" "}
          Tu es inscrit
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
            <Busy when={pending === "unregister"} label="Désinscription…">
              Me désinscrire
            </Busy>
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
            <Busy when={pending === "card"} label="Redirection vers le paiement…">
              Reprendre le paiement
            </Busy>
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
  } else if (restricted && qualification.isError) {
    body = (
      <p role="alert" className="text-sm text-destructive">
        Impossible de vérifier ta qualification. Recharge la page.
      </p>
    );
  } else if (restricted && !qualification.data) {
    body = (
      <div className="space-y-2 text-sm">
        <p className="font-medium">Réservé aux joueurs qualifiés</p>
        <p className="text-muted-foreground">
          Tu ne fais pas partie des qualifiés de cette phase finale.
        </p>
        <Link href="/championnats" className="text-link underline">
          Voir les qualifiés
        </Link>
      </div>
    );
  } else if (!paid) {
    body = (
      <div className="space-y-2">
        {freeEntry ? (
          <p className="text-sm text-success">
            Tenant du titre des Légendes : ton inscription est offerte.
          </p>
        ) : null}
        <Button size="lg" className="w-full" disabled={busy} onClick={() => action.mutate("free")}>
          <Busy when={pending === "free"} label="Réservation…">
            {freeEntry ? "Réserver ma place (offerte)" : "Réserver ma place (gratuit)"}
          </Busy>
        </Button>
      </div>
    );
  } else {
    const tickets = wallet.data?.balance ?? 0;
    const remaining = subscription.data?.subscription ? subscription.data.remaining_this_month : 0;
    body = (
      <div className="space-y-2">
        <Button size="lg" className="w-full" disabled={busy} onClick={() => action.mutate("card")}>
          <Busy when={pending === "card"} label="Redirection vers le paiement…">
            <CreditCardIcon aria-hidden /> Payer {priceLabel(tournament.ticket_price_cents)} par
            carte
          </Busy>
        </Button>
        {tickets > 0 ? (
          <Button
            size="lg"
            variant="outline"
            className="w-full"
            disabled={busy}
            onClick={() => action.mutate("ticket")}
          >
            <Busy when={pending === "ticket"} label="Réservation…">
              <TicketIcon aria-hidden /> Utiliser un ticket ({plural(tickets, "restant")})
            </Busy>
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
            <Busy when={pending === "subscription"} label="Réservation…">
              <CrownIcon aria-hidden /> Inclus dans mon abonnement ({remaining} ce mois-ci)
            </Busy>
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
            <span className="font-sans text-sm font-normal text-muted-foreground tabular-nums">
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
