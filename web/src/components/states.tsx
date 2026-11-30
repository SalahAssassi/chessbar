import { AlertTriangleIcon, InboxIcon } from "lucide-react";

import { Pawn } from "@/components/chess/pieces";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";

/** États communs à tous les écrans : chargement, erreur, vide. */

export function LoadingState({
  label = "Chargement…",
  rows = 3,
}: {
  label?: string;
  rows?: number;
}) {
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message =
    error instanceof ApiError ? error.message : "Impossible de charger ces informations.";
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-8 text-center"
    >
      <AlertTriangleIcon className="size-8 text-destructive" aria-hidden />
      <p>{message}</p>
      {onRetry ? (
        <Button variant="outline" onClick={onRetry}>
          Réessayer
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon = "pawn",
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  icon?: "pawn" | "inbox";
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
      {icon === "pawn" ? (
        <Pawn className="size-10 text-walnut" />
      ) : (
        <InboxIcon className="size-10 text-muted-foreground" aria-hidden />
      )}
      <p className="font-heading text-lg">{title}</p>
      {description ? <p className="max-w-md text-sm text-muted-foreground">{description}</p> : null}
      {action}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-10 flex flex-col gap-5 sm:mb-12 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-3">
        {/* Filet laiton : même accent que le sur-titre de l'accueil */}
        <span aria-hidden className="block h-0.5 w-10 rounded-full bg-brass" />
        <h1 className="text-4xl leading-[1.1] sm:text-5xl">{title}</h1>
        {description ? (
          <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            {description}
          </p>
        ) : null}
      </div>
      {actions}
    </div>
  );
}
