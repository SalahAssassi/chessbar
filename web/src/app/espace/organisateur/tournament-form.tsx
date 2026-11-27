"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Field, FormError } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { api, ApiError } from "@/lib/api";
import { parisInputToIso, parseEuros } from "@/lib/format";
import type { Tournament, VenuePin } from "@/lib/types";

const selectClass = "h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm";

/** Création d'un tournoi (brouillon) ; publication après l'accord du bar. */
export function TournamentForm() {
  const router = useRouter();
  const client = useQueryClient();
  const venues = useQuery({
    queryKey: ["venue-map", "", ""],
    queryFn: () => api<VenuePin[]>("venues/map"),
  });
  const create = useMutation({
    mutationFn: (data: FormData) => {
      const price = parseEuros(String(data.get("price") || "0"));
      if (price === null) throw new ApiError(400, "Prix du ticket : montant invalide.");
      const startsAt = String(data.get("starts_at") || "");
      if (!startsAt) throw new ApiError(400, "Indique la date et l'heure du tournoi.");
      return api<Tournament>("tournaments", {
        method: "POST",
        json: {
          title: data.get("title"),
          venue_id: Number(data.get("venue_id")),
          starts_at: parisInputToIso(startsAt),
          max_players: Number(data.get("max_players")),
          ticket_price_cents: price,
          time_control: data.get("time_control"),
          format: data.get("format"),
          swiss_rounds: Number(data.get("swiss_rounds") || 5),
          description: data.get("description") || "",
          status: "draft",
        },
      });
    },
    onSuccess: (t) => {
      toast.success(
        t.venue_approved
          ? "Tournoi créé : tu peux le publier."
          : "Tournoi créé : il attend l'accord du bar avant publication.",
      );
      client.invalidateQueries({ queryKey: ["organized"] });
      router.push(`/espace/organisateur/${t.slug}`);
    },
  });
  const err = create.error instanceof ApiError ? create.error : undefined;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate(new FormData(e.currentTarget));
      }}
    >
      <FormError
        message={err && !Object.keys(err.errors).length ? err.message : err?.field("status")}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          name="title"
          label="Titre"
          required
          placeholder="Blitz du mardi"
          error={err?.field("title")}
        />
        <div className="space-y-1.5">
          <Label htmlFor="venue_id">Bar</Label>
          <select
            id="venue_id"
            name="venue_id"
            required
            className={selectClass}
            disabled={venues.isPending}
          >
            {venues.data?.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} — {v.city}
              </option>
            ))}
          </select>
          {err?.field("venue_id") ? (
            <p className="text-sm text-destructive">{err.field("venue_id")}</p>
          ) : null}
        </div>
        <Field
          name="starts_at"
          label="Début (heure de Paris)"
          type="datetime-local"
          required
          error={err?.field("starts_at")}
        />
        <Field
          name="max_players"
          label="Places"
          type="number"
          min={2}
          max={200}
          defaultValue={16}
          error={err?.field("max_players")}
        />
        <Field
          name="price"
          label="Prix du ticket (€)"
          inputMode="decimal"
          defaultValue="5"
          hint="0 = gratuit"
          error={err?.field("ticket_price_cents")}
        />
        <Field
          name="time_control"
          label="Cadence"
          defaultValue="5+3"
          hint="minutes + incrément"
          error={err?.field("time_control")}
        />
        <div className="space-y-1.5">
          <Label htmlFor="format">Format</Label>
          <select id="format" name="format" className={selectClass} defaultValue="auto">
            <option value="auto">Automatique (selon le nombre de joueurs)</option>
            <option value="round_robin">Toutes rondes</option>
            <option value="swiss">Système suisse</option>
          </select>
        </div>
        <Field
          name="swiss_rounds"
          label="Rondes (système suisse)"
          type="number"
          min={1}
          max={15}
          defaultValue={5}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="t-description">Description</Label>
        <textarea
          id="t-description"
          name="description"
          rows={3}
          className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm"
        />
      </div>
      <Button type="submit" disabled={create.isPending}>
        {create.isPending ? "Création…" : "Créer le tournoi"}
      </Button>
    </form>
  );
}
