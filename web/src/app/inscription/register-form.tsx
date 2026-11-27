"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { type Path, useForm } from "react-hook-form";
import { z } from "zod";

import { Field, FormError } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { ME_KEY } from "@/hooks/use-me";
import { ApiError, auth } from "@/lib/api";

const schema = z.object({
  first_name: z.string().trim().min(1, "Indique ton prénom.").max(150),
  last_name: z.string().trim().min(1, "Indique ton nom.").max(150),
  email: z.email("Adresse email invalide."),
  password: z.string().min(8, "8 caractères minimum."),
  city: z.string().trim().max(100).optional(),
  role: z.enum(["player", "venue_owner"]),
  referral_code: z.string().trim().max(12).optional(),
  accept_terms: z.literal(true, { error: "Tu dois accepter les CGU pour créer un compte." }),
  marketing_opt_in: z.boolean(),
});

type Values = z.infer<typeof schema>;

const ROLES = [
  { value: "player", label: "Joueur", hint: "Je veux jouer des tournois et progresser." },
  { value: "venue_owner", label: "Bar partenaire", hint: "J'accueille des tournois dans mon bar." },
] as const;

export function RegisterForm() {
  const router = useRouter();
  const params = useSearchParams();
  const client = useQueryClient();
  const [error, setError] = useState<string>();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      role: "player",
      referral_code: params.get("parrain") ?? "",
      marketing_opt_in: false,
    },
  });
  const { errors, isSubmitting } = form.formState;

  async function onSubmit(values: Values) {
    setError(undefined);
    try {
      await auth.register(values);
    } catch (err) {
      if (!(err instanceof ApiError)) {
        setError("Inscription impossible.");
        return;
      }
      let placed = false;
      for (const name of Object.keys(schema.shape) as Path<Values>[]) {
        const message = err.field(name);
        if (message) {
          form.setError(name, { message });
          placed = true;
        }
      }
      if (!placed || err.field("non_field_errors")) setError(err.message);
      return;
    }
    await client.invalidateQueries({ queryKey: ME_KEY });
    router.push("/espace?bienvenue=1");
    router.refresh();
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-4">
      <FormError message={error} />
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Je suis</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {ROLES.map((role) => (
            <label
              key={role.value}
              className="flex cursor-pointer flex-col gap-1 rounded-lg border p-3 has-checked:border-brass has-checked:bg-brass/10"
            >
              <span className="flex items-center gap-2 font-medium">
                <input type="radio" value={role.value} {...form.register("role")} />
                {role.label}
              </span>
              <span className="text-xs text-muted-foreground">{role.hint}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Prénom"
          autoComplete="given-name"
          error={errors.first_name?.message}
          {...form.register("first_name")}
        />
        <Field
          label="Nom"
          autoComplete="family-name"
          error={errors.last_name?.message}
          {...form.register("last_name")}
        />
      </div>
      <Field
        label="Email"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        {...form.register("email")}
      />
      <Field
        label="Mot de passe"
        type="password"
        autoComplete="new-password"
        hint="8 caractères minimum, évite les mots de passe trop courants."
        error={errors.password?.message}
        {...form.register("password")}
      />
      <Field
        label="Ville (facultatif)"
        autoComplete="address-level2"
        error={errors.city?.message}
        {...form.register("city")}
      />
      <Field
        label="Code parrain (facultatif)"
        autoCapitalize="characters"
        error={errors.referral_code?.message}
        {...form.register("referral_code")}
      />
      <div className="space-y-2 text-sm">
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" {...form.register("accept_terms")} />
          <span>
            J&apos;accepte les{" "}
            <Link href="/cgu" className="text-link underline" target="_blank">
              conditions générales
            </Link>{" "}
            et la{" "}
            <Link href="/confidentialite" className="text-link underline" target="_blank">
              politique de confidentialité
            </Link>
            .
          </span>
        </label>
        {errors.accept_terms ? (
          <p role="alert" className="text-destructive">
            {errors.accept_terms.message}
          </p>
        ) : null}
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" {...form.register("marketing_opt_in")} />
          <span className="text-muted-foreground">
            Je souhaite recevoir les actualités et promotions ChessBar (désinscription en un clic).
          </span>
        </label>
      </div>
      <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? "Création du compte…" : "Créer mon compte"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Déjà inscrit ?{" "}
        <Link
          href="/connexion"
          className="font-medium text-link underline-offset-4 hover:underline"
        >
          Se connecter
        </Link>
      </p>
    </form>
  );
}
