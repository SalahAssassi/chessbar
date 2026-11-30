"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/forms/field";
import { ErrorState, LoadingState, PageHeader } from "@/components/states";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ME_KEY, useMe } from "@/hooks/use-me";
import { api, ApiError, auth } from "@/lib/api";
import type { Me } from "@/lib/types";

function ProfileForm({ me }: { me: Me }) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (data: FormData) =>
      api<Me>("accounts/me", {
        method: "PATCH",
        json: {
          first_name: data.get("first_name"),
          last_name: data.get("last_name"),
          city: data.get("city"),
          phone: data.get("phone"),
          marketing_opt_in: data.get("marketing_opt_in") === "on",
        },
      }),
    onSuccess: (updated) => {
      client.setQueryData(ME_KEY, updated);
      toast.success("Profil enregistré.");
    },
  });
  const err = save.error instanceof ApiError ? save.error : undefined;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(new FormData(e.currentTarget));
      }}
    >
      <FormError message={err && !Object.keys(err.errors).length ? err.message : undefined} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          name="first_name"
          label="Prénom"
          defaultValue={me.first_name}
          error={err?.field("first_name")}
        />
        <Field
          name="last_name"
          label="Nom"
          defaultValue={me.last_name}
          error={err?.field("last_name")}
        />
        <Field name="city" label="Ville" defaultValue={me.city} error={err?.field("city")} />
        <Field
          name="phone"
          label="Téléphone"
          type="tel"
          defaultValue={me.phone}
          error={err?.field("phone")}
        />
      </div>
      <Field
        label="Email"
        defaultValue={me.email}
        disabled
        hint="L'email sert d'identifiant de connexion."
      />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="marketing_opt_in" defaultChecked={me.marketing_opt_in} />
        Recevoir les actualités et promotions ChessBar
      </label>
      <Button type="submit" disabled={save.isPending}>
        {save.isPending ? "Enregistrement…" : "Enregistrer"}
      </Button>
    </form>
  );
}

function PasswordForm() {
  const change = useMutation({
    mutationFn: (data: FormData) =>
      api<void>("accounts/me/password", {
        method: "POST",
        json: { current_password: data.get("current"), new_password: data.get("new") },
      }),
    onSuccess: () => toast.success("Mot de passe modifié."),
  });
  const err = change.error instanceof ApiError ? change.error : undefined;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        change.mutate(new FormData(form), { onSuccess: () => form.reset() });
      }}
    >
      <Field
        name="current"
        label="Mot de passe actuel"
        type="password"
        autoComplete="current-password"
        error={err?.field("current_password")}
      />
      <Field
        name="new"
        label="Nouveau mot de passe"
        type="password"
        autoComplete="new-password"
        error={err?.field("new_password")}
      />
      <Button type="submit" variant="outline" disabled={change.isPending}>
        Changer le mot de passe
      </Button>
    </form>
  );
}

function DeleteAccount() {
  const router = useRouter();
  const client = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const remove = useMutation({
    mutationFn: (password: string) =>
      api<void>("accounts/me", { method: "DELETE", json: { password } }),
    onSuccess: async () => {
      await auth.logout();
      client.clear();
      toast.success("Ton compte a été supprimé.");
      router.push("/");
      router.refresh();
    },
  });
  const err = remove.error instanceof ApiError ? remove.error : undefined;
  if (!confirm) {
    return (
      <Button variant="destructive" onClick={() => setConfirm(true)}>
        Supprimer mon compte
      </Button>
    );
  }
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        remove.mutate(String(new FormData(e.currentTarget).get("password")));
      }}
    >
      <p className="text-sm">
        Tes données personnelles seront effacées ; tes résultats de tournoi resteront anonymes.
        Cette action est définitive.
      </p>
      <Field
        name="password"
        label="Confirme avec ton mot de passe"
        type="password"
        autoComplete="current-password"
        error={err?.field("password")}
      />
      <div className="flex gap-2">
        <Button type="submit" variant="destructive" disabled={remove.isPending}>
          Supprimer définitivement
        </Button>
        <Button type="button" variant="ghost" onClick={() => setConfirm(false)}>
          Annuler
        </Button>
      </div>
    </form>
  );
}

export default function ProfilePage() {
  const { data: me, isPending, error, refetch } = useMe();
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:py-16">
      <PageHeader title="Mon profil" />
      {isPending ? (
        <LoadingState />
      ) : error || !me ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Coordonnées</CardTitle>
            </CardHeader>
            <CardContent>
              <ProfileForm me={me} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Mot de passe</CardTitle>
            </CardHeader>
            <CardContent>
              <PasswordForm />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Mes données</CardTitle>
              <CardDescription>
                Télécharge toutes les informations que nous détenons sur toi, ou supprime ton
                compte.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-start">
              <a
                href="/api/backend/accounts/me/export"
                download
                className={buttonVariants({ variant: "outline" })}
              >
                Télécharger mes données
              </a>
              <DeleteAccount />
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
