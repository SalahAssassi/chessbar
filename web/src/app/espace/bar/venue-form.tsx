"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Field, FormError } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { api, ApiError } from "@/lib/api";
import { euros, parseEuros } from "@/lib/format";
import type { Venue } from "@/lib/types";

type ManagedVenue = Venue & { siret?: string; avg_spend_per_player_cents?: number };

/** Création ou modification de la fiche d'un bar (la validation est faite par l'admin). */
export function VenueForm({ venue, onDone }: { venue?: ManagedVenue; onDone?: () => void }) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (data: FormData) => {
      const spend = parseEuros(String(data.get("avg_spend") || "0"));
      if (spend === null) throw new ApiError(400, "Consommation moyenne : montant invalide.");
      const body: Record<string, unknown> = {
        name: data.get("name"),
        address: data.get("address"),
        city: data.get("city"),
        postal_code: data.get("postal_code"),
        website: data.get("website") || "",
        siret: data.get("siret") || "",
        capacity: Number(data.get("capacity") || 20),
        description: data.get("description") || "",
        avg_spend_per_player_cents: spend,
      };
      return venue
        ? api<Venue>(`venues/${venue.slug}`, { method: "PATCH", json: body })
        : api<Venue>("venues", { method: "POST", json: body });
    },
    onSuccess: () => {
      toast.success(
        venue ? "Fiche enregistrée." : "Fiche envoyée : elle sera validée par notre équipe.",
      );
      client.invalidateQueries({ queryKey: ["my-venues"] });
      onDone?.();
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
          name="name"
          label="Nom du bar"
          required
          defaultValue={venue?.name}
          error={err?.field("name")}
        />
        <Field
          name="website"
          label="Site web (facultatif)"
          type="url"
          defaultValue={venue?.website}
          error={err?.field("website")}
        />
        <Field
          name="address"
          label="Adresse"
          required
          defaultValue={venue?.address}
          error={err?.field("address")}
        />
        <Field
          name="city"
          label="Ville"
          required
          defaultValue={venue?.city}
          error={err?.field("city")}
        />
        <Field
          name="postal_code"
          label="Code postal"
          required
          defaultValue={venue?.postal_code}
          error={err?.field("postal_code")}
        />
        <Field
          name="siret"
          label="SIRET"
          inputMode="numeric"
          defaultValue={venue?.siret}
          error={err?.field("siret")}
        />
        <Field
          name="capacity"
          label="Places assises pour un tournoi"
          type="number"
          min={2}
          defaultValue={venue?.capacity ?? 20}
          error={err?.field("capacity")}
        />
        <Field
          name="avg_spend"
          label="Consommation moyenne par joueur (€)"
          inputMode="decimal"
          defaultValue={
            venue?.avg_spend_per_player_cents
              ? euros(venue.avg_spend_per_player_cents).replace(/\s?€/, "")
              : ""
          }
          hint="Sert à estimer le chiffre d'affaires indirect généré par les tournois."
          error={err?.field("avg_spend_per_player_cents")}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="description">Présentation</Label>
        <textarea
          id="description"
          name="description"
          rows={3}
          defaultValue={venue?.description}
          className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm"
        />
      </div>
      <Button type="submit" disabled={save.isPending}>
        {save.isPending ? "Enregistrement…" : venue ? "Enregistrer" : "Envoyer ma fiche"}
      </Button>
    </form>
  );
}
