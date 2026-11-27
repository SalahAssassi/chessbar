"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { toast } from "sonner";

import { Field, FormError } from "@/components/forms/field";
import { ErrorState, LoadingState } from "@/components/states";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useMe } from "@/hooks/use-me";
import { api, ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";

type Application = {
  id: number;
  kind: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
};

const STATUS = { pending: "en cours d'examen", approved: "acceptée", rejected: "refusée" };
const selectClass = "h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm";

export function ApplicationForm() {
  const client = useQueryClient();
  const { data: me, isPending: meLoading } = useMe();
  const applications = useQuery({
    queryKey: ["organizer-applications"],
    enabled: Boolean(me),
    queryFn: () => api<Application[]>("accounts/organizer-application"),
  });
  const apply = useMutation({
    mutationFn: (data: FormData) =>
      api("accounts/organizer-application", {
        method: "POST",
        json: Object.fromEntries(data.entries()),
      }),
    onSuccess: () => {
      toast.success("Candidature envoyée : nous revenons vers toi rapidement.");
      client.invalidateQueries({ queryKey: ["organizer-applications"] });
    },
  });
  const err = apply.error instanceof ApiError ? apply.error : undefined;

  if (meLoading) return <LoadingState rows={2} />;
  if (!me) {
    return (
      <Link
        href="/connexion?suivant=/devenir-organisateur"
        className={buttonVariants({ size: "lg" })}
      >
        Me connecter pour candidater
      </Link>
    );
  }
  if (["organizer", "admin"].includes(me.role)) {
    return (
      <Link href="/espace/organisateur" className={buttonVariants({ size: "lg" })}>
        Tu es déjà organisateur : accéder à mon espace
      </Link>
    );
  }
  if (applications.isPending) return <LoadingState rows={2} />;
  if (applications.error)
    return <ErrorState error={applications.error} onRetry={() => applications.refetch()} />;
  const pending = applications.data.find((a) => a.status === "pending");
  if (pending) {
    return (
      <p className="rounded-xl border bg-card p-4">
        Ta candidature du {formatDate(pending.created_at)} est {STATUS.pending}.
      </p>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        apply.mutate(new FormData(e.currentTarget));
      }}
    >
      {applications.data.length ? (
        <p className="text-sm text-muted-foreground">
          Dernière candidature : {STATUS[applications.data[0].status]}.
        </p>
      ) : null}
      <FormError message={err && !Object.keys(err.errors).length ? err.message : undefined} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="kind">Je candidate comme</Label>
          <select id="kind" name="kind" className={selectClass}>
            <option value="ambassador">Ambassadeur</option>
            <option value="franchise">Franchise</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="legal_status">Statut</Label>
          <select id="legal_status" name="legal_status" className={selectClass}>
            <option value="individual">Particulier</option>
            <option value="micro">Micro-entreprise</option>
            <option value="company">Société</option>
            <option value="association">Association</option>
          </select>
        </div>
        <Field
          name="company_name"
          label="Raison sociale (si structure)"
          error={err?.field("company_name")}
        />
        <Field
          name="siret"
          label="SIRET ou SIREN (si structure)"
          inputMode="numeric"
          error={err?.field("siret")}
        />
        <Field
          name="city"
          label="Ville"
          required
          defaultValue={me.city}
          error={err?.field("city")}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="motivation">Ta motivation et ton expérience</Label>
        <textarea
          id="motivation"
          name="motivation"
          required
          maxLength={3000}
          rows={5}
          className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm"
        />
        {err?.field("motivation") ? (
          <p className="text-sm text-destructive">{err.field("motivation")}</p>
        ) : null}
      </div>
      <Button type="submit" disabled={apply.isPending}>
        Envoyer ma candidature
      </Button>
    </form>
  );
}
