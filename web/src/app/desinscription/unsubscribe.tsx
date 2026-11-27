"use client";

import { useMutation } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api";

export function Unsubscribe() {
  const token = useSearchParams().get("token") ?? "";
  const unsubscribe = useMutation({
    mutationFn: () =>
      api<{ detail: string }>("notifications/unsubscribe", { method: "POST", json: { token } }),
  });
  if (!token) return <p className="text-muted-foreground">Lien de désinscription incomplet.</p>;
  if (unsubscribe.isSuccess) return <p role="status">{unsubscribe.data.detail}</p>;
  return (
    <div className="space-y-3">
      <p>
        Tu ne recevras plus nos actualités ni nos promotions. Les emails liés à tes inscriptions
        continueront d&apos;arriver.
      </p>
      {unsubscribe.error ? (
        <p role="alert" className="text-destructive">
          {unsubscribe.error instanceof ApiError
            ? unsubscribe.error.message
            : "Désinscription impossible."}
        </p>
      ) : null}
      <Button disabled={unsubscribe.isPending} onClick={() => unsubscribe.mutate()}>
        Confirmer la désinscription
      </Button>
    </div>
  );
}
