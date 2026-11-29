"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellOffIcon, BellRingIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { disablePush, enablePush, PushError, pushState } from "@/lib/push";

const KEY = ["push-state"] as const;

/** Activer ou couper les notifications push sur ce navigateur. Masqué si Firebase n'est pas
 * configuré. */
export function PushToggle() {
  const client = useQueryClient();
  const state = useQuery({ queryKey: KEY, queryFn: pushState, staleTime: Infinity });
  const toggle = useMutation({
    mutationFn: (on: boolean) => (on ? enablePush() : disablePush()),
    onSuccess: (_, on) => {
      toast.success(on ? "Notifications activées sur ce navigateur." : "Notifications coupées.");
      client.invalidateQueries({ queryKey: KEY });
    },
    onError: (error) => {
      toast.error(
        error instanceof PushError || error instanceof ApiError
          ? error.message
          : "Action impossible. Réessaie.",
      );
      client.invalidateQueries({ queryKey: KEY });
    },
  });

  if (state.isPending) return <Skeleton className="h-16 w-full" />;
  if (state.isError || state.data === "unavailable") return null;

  return (
    <section
      aria-labelledby="push-title"
      className="mb-6 flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="space-y-1">
        <h2 id="push-title" className="text-base font-medium">
          Notifications sur ce navigateur
        </h2>
        <p className="text-sm text-muted-foreground">
          {state.data === "unsupported"
            ? "Ton navigateur ne prend pas en charge les notifications push."
            : state.data === "denied"
              ? "Notifications bloquées : autorise-les dans les réglages de ton navigateur."
              : "Rappels de tournoi, inscriptions et qualifications, même site fermé."}
        </p>
      </div>
      {state.data === "enabled" ? (
        <Button variant="outline" disabled={toggle.isPending} onClick={() => toggle.mutate(false)}>
          <BellOffIcon aria-hidden /> Couper
        </Button>
      ) : state.data === "disabled" ? (
        <Button disabled={toggle.isPending} onClick={() => toggle.mutate(true)}>
          <BellRingIcon aria-hidden /> Activer
        </Button>
      ) : null}
    </section>
  );
}
