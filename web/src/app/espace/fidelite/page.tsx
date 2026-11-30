"use client";

import { useQuery } from "@tanstack/react-query";
import { CheckIcon, CopyIcon, MedalIcon } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Knight } from "@/components/chess/pieces";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { euros, formatDate, plural } from "@/lib/format";
import type { PlayerCard, ReferralSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

function QrCode({ value, label }: { value: string; label: string }) {
  const [svg, setSvg] = useState<string>();
  useEffect(() => {
    let alive = true;
    QRCode.toString(value, { type: "svg", margin: 1, errorCorrectionLevel: "M" }).then((out) => {
      if (alive) setSvg(out);
    });
    return () => {
      alive = false;
    };
  }, [value]);
  if (!svg) return <div className="size-36 animate-pulse rounded-md bg-muted" />;
  return (
    <div
      role="img"
      aria-label={label}
      className="size-36 rounded-md bg-white p-1 [&_svg]:size-full"
      // SVG généré localement par la bibliothèque qrcode à partir d'une URL de notre site
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div className="flex items-center gap-2">
      <code
        className={cn(
          "flex-1 truncate rounded-md border bg-muted px-3 py-2 text-sm transition-colors duration-300",
          copied && "border-success/60",
        )}
        title={value}
      >
        {value}
      </code>
      <Button
        variant="outline"
        size="icon"
        aria-label={copied ? `${label} copié` : `Copier ${label}`}
        className={cn(copied && "border-success/60 text-success hover:text-success")}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            toast.success("Copié !");
            setCopied(true);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => setCopied(false), 2000);
          } catch {
            toast.error("Copie impossible : sélectionne le texte manuellement.");
          }
        }}
      >
        {/* La coche remplace l'icône deux secondes : confirmation visible sans quitter le champ */}
        {copied ? <CheckIcon key="ok" className="animate-pop-in" /> : <CopyIcon key="copy" />}
      </Button>
    </div>
  );
}

export default function LoyaltyPage() {
  const card = useQuery({
    queryKey: ["player-card"],
    queryFn: () => api<PlayerCard>("loyalty/card"),
  });
  const referral = useQuery({
    queryKey: ["referral"],
    queryFn: () => api<ReferralSummary>("loyalty/referral"),
  });

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-12 sm:py-16">
      <PageHeader title="Parrainage et badges" />
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Ma carte joueur</CardTitle>
            <CardDescription>
              Montre-la au bar : le QR code ouvre ton profil public.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {card.isPending ? (
              <LoadingState rows={2} />
            ) : card.error ? (
              <ErrorState error={card.error} onRetry={() => card.refetch()} />
            ) : (
              <div className="flex items-center gap-5 rounded-xl border-2 border-brass/60 bg-gradient-to-br from-walnut/30 to-transparent p-5">
                <QrCode value={card.data.profile_url} label="QR code vers mon profil public" />
                <div className="space-y-1">
                  <Knight className="size-8 text-brass" />
                  <p className="font-heading text-2xl">{card.data.name}</p>
                  <p className="text-sm text-muted-foreground">Elo {card.data.rating}</p>
                  <p className="text-sm text-muted-foreground">
                    {plural(card.data.badges.length, "badge")}
                  </p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Parrainage</CardTitle>
            <CardDescription>
              {referral.data
                ? `Quand un filleul prend son premier abonnement, tu reçois ${euros(referral.data.reward_cents)} de réduction sur ta prochaine facture.`
                : "Invite tes amis à jouer."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {referral.isPending ? (
              <LoadingState rows={2} />
            ) : referral.error ? (
              <ErrorState error={referral.error} onRetry={() => referral.refetch()} />
            ) : (
              <>
                <CopyField label="mon code" value={referral.data.code} />
                <CopyField label="mon lien" value={referral.data.link} />
                <p className="text-sm text-muted-foreground">
                  {plural(referral.data.referrals, "filleul")} ·{" "}
                  {plural(referral.data.rewarded, "réduction obtenue", "réductions obtenues")} (
                  {euros(referral.data.total_reward_cents)})
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <section aria-labelledby="badges" className="space-y-3">
        <h2 id="badges" className="text-2xl">
          Mes badges
        </h2>
        {card.isPending ? (
          <LoadingState rows={1} />
        ) : card.error ? null : !card.data.badges.length ? (
          <EmptyState
            title="Pas encore de badge"
            description="Termine 5 tournois ou gagne 100 points d'Elo pour décrocher les premiers."
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {card.data.badges.map((b) => (
              <li
                key={`${b.badge.code}-${b.awarded_at}`}
                className="flex gap-3 rounded-xl surface p-4"
              >
                <MedalIcon className="size-8 shrink-0 text-brass" aria-hidden />
                <div>
                  <p className="font-medium">{b.badge.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {b.badge.description}
                    {b.venue ? ` — ${b.venue}` : ""}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Obtenu le {formatDate(b.awarded_at)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
