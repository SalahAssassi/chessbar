"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/forms/field";
import { ConnectCard } from "@/components/payments/connect-card";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api, ApiError, type Paginated } from "@/lib/api";
import { euros, parseEuros } from "@/lib/format";
import {
  type CoachSales,
  COURSE_STATUS_LABELS,
  LEVEL_LABELS,
  type ManagedCourse,
} from "@/lib/types";

function NewCourse() {
  const router = useRouter();
  const create = useMutation({
    mutationFn: (data: FormData) => {
      const price = parseEuros(String(data.get("price") || "0"));
      if (price === null) throw new ApiError(400, "Prix : montant invalide.");
      return api<ManagedCourse>("academy/manage/courses", {
        method: "POST",
        json: { title: data.get("title"), level: data.get("level"), price_cents: price },
      });
    },
    onSuccess: (course) => {
      toast.success("Cours créé : ajoute maintenant tes sections et leçons.");
      router.push(`/espace/formateur/${course.slug}`);
    },
  });
  const err = create.error instanceof ApiError ? create.error : undefined;
  return (
    <form
      className="grid gap-4 sm:grid-cols-[1fr_180px_140px_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate(new FormData(e.currentTarget));
      }}
    >
      <Field name="title" label="Titre du cours" required error={err?.field("title")} />
      <div className="space-y-1.5">
        <label htmlFor="level" className="text-sm font-medium">
          Niveau
        </label>
        <select
          id="level"
          name="level"
          className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
        >
          {Object.entries(LEVEL_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <Field name="price" label="Prix (€)" inputMode="decimal" defaultValue="19" />
      <Button type="submit" disabled={create.isPending}>
        Créer
      </Button>
      <div className="sm:col-span-4">
        <FormError message={err && !Object.keys(err.errors).length ? err.message : undefined} />
      </div>
    </form>
  );
}

export default function CoachSpacePage() {
  const client = useQueryClient();
  const [creating, setCreating] = useState(false);
  const courses = useQuery({
    queryKey: ["manage-courses"],
    queryFn: () => api<Paginated<ManagedCourse>>("academy/manage/courses"),
  });
  const sales = useQuery({
    queryKey: ["coach-sales"],
    queryFn: () => api<CoachSales>("academy/manage/courses/sales"),
  });
  const salesBy = new Map(sales.data?.courses.map((c) => [c.slug, c]) ?? []);

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10">
      <PageHeader
        title="Mes cours"
        description="Crée tes cours, suis tes ventes et tes reversements."
        actions={
          <Button onClick={() => setCreating((v) => !v)}>
            {creating ? "Fermer" : "Nouveau cours"}
          </Button>
        }
      />
      {creating ? (
        <Card>
          <CardContent className="pt-6">
            <NewCourse />
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">Ventes</p>
          <p className="font-heading text-3xl tabular-nums">{sales.data?.total_sales ?? "—"}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">Tes revenus (part formateur)</p>
          <p className="font-heading text-3xl tabular-nums">
            {sales.data ? euros(sales.data.total_revenue_cents) : "—"}
          </p>
        </div>
      </div>

      {courses.isPending ? (
        <LoadingState rows={3} />
      ) : courses.error ? (
        <ErrorState error={courses.error} onRetry={() => courses.refetch()} />
      ) : !courses.data.results.length ? (
        <EmptyState title="Aucun cours" description="Crée ton premier cours en un clic." />
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {courses.data.results.map((course) => (
            <li key={course.slug}>
              <Link
                href={`/espace/formateur/${course.slug}`}
                onClick={() => client.removeQueries({ queryKey: ["manage-course", course.slug] })}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-muted/40"
              >
                <span>
                  <span className="block font-medium">{course.title}</span>
                  <span className="text-sm text-muted-foreground">
                    {LEVEL_LABELS[course.level]} ·{" "}
                    {course.price_cents ? euros(course.price_cents) : "Gratuit"} ·{" "}
                    {salesBy.get(course.slug)?.sales ?? 0} vente(s)
                  </span>
                </span>
                <Badge variant={course.status === "published" ? "default" : "secondary"}>
                  {COURSE_STATUS_LABELS[course.status]}
                </Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Suspense fallback={<LoadingState rows={1} />}>
        <ConnectCard />
      </Suspense>
    </div>
  );
}
