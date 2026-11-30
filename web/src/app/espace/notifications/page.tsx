"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";

import { PushToggle } from "@/components/push-toggle";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { api, type Paginated } from "@/lib/api";
import { formatDate } from "@/lib/format";
import type { InboxItem } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function NotificationsPage() {
  const client = useQueryClient();
  const inbox = useQuery({
    queryKey: ["inbox"],
    queryFn: () => api<Paginated<InboxItem>>("notifications/inbox"),
  });
  const refresh = () => {
    client.invalidateQueries({ queryKey: ["inbox"] });
    client.invalidateQueries({ queryKey: ["unread"] });
  };
  const readAll = useMutation({
    mutationFn: () => api("notifications/inbox/read-all", { method: "POST" }),
    onSuccess: refresh,
  });
  const read = useMutation({
    mutationFn: (id: number) => api(`notifications/inbox/${id}/read`, { method: "POST" }),
    onSuccess: refresh,
  });

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
      <PageHeader
        title="Notifications"
        actions={
          <Button variant="outline" disabled={readAll.isPending} onClick={() => readAll.mutate()}>
            Tout marquer comme lu
          </Button>
        }
      />
      <PushToggle />
      {inbox.isPending ? (
        <LoadingState rows={3} />
      ) : inbox.error ? (
        <ErrorState error={inbox.error} onRetry={() => inbox.refetch()} />
      ) : !inbox.data.results.length ? (
        <EmptyState icon="inbox" title="Aucune notification" />
      ) : (
        <ul className="divide-y rounded-xl surface">
          {inbox.data.results.map((n) => (
            <li key={n.id} className={cn("space-y-1 px-4 py-3", !n.is_read && "bg-brass/5")}>
              <div className="flex items-start justify-between gap-3">
                <p className={cn("font-medium", !n.is_read && "text-brass")}>
                  {!n.is_read ? <span className="sr-only">Non lue : </span> : null}
                  {n.title}
                </p>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {formatDate(n.created_at)}
                </span>
              </div>
              <p className="text-sm text-muted-foreground">{n.body}</p>
              <div className="flex gap-3 text-sm">
                {n.url && !n.url.startsWith("http") ? (
                  <Link
                    href={`/${n.url.replace(/^\/+/, "")}`}
                    className="text-link underline-offset-4 hover:underline"
                    onClick={() => read.mutate(n.id)}
                  >
                    Voir
                  </Link>
                ) : null}
                {!n.is_read ? (
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-foreground"
                    onClick={() => read.mutate(n.id)}
                  >
                    Marquer comme lue
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
