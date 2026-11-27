"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2Icon, UploadIcon } from "lucide-react";
import Link from "next/link";
import { use, useState } from "react";
import { toast } from "sonner";

import { formatFenLines, parseFenLines } from "@/components/academy/fen-lines";
import { Field, FormError } from "@/components/forms/field";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { api, ApiError, type Paginated } from "@/lib/api";
import { euros, parseEuros } from "@/lib/format";
import {
  COURSE_STATUS_LABELS,
  LEVEL_LABELS,
  type ManagedCourse,
  type ManagedLesson,
  type ManagedSection,
  type VenuePin,
} from "@/lib/types";

const selectClass = "h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm";
const areaClass = "w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm";
const PDF_MAX_BYTES = 20 * 1024 * 1024;

function errorText(e: unknown) {
  return e instanceof ApiError ? e.message : "Action impossible.";
}

function CourseSettings({ course }: { course: ManagedCourse }) {
  const client = useQueryClient();
  const venues = useQuery({
    queryKey: ["venue-map", "", ""],
    queryFn: () => api<VenuePin[]>("venues/map"),
  });
  const save = useMutation({
    mutationFn: (data: FormData) => {
      const price = parseEuros(String(data.get("price") || "0"));
      if (price === null) throw new ApiError(400, "Prix : montant invalide.");
      const venue = String(data.get("venue_id") || "");
      return api<ManagedCourse>(`academy/manage/courses/${course.slug}`, {
        method: "PATCH",
        json: {
          title: data.get("title"),
          summary: data.get("summary"),
          description: data.get("description"),
          level: data.get("level"),
          price_cents: price,
          venue_id: venue ? Number(venue) : null,
          status: data.get("status"),
        },
      });
    },
    onSuccess: (updated) => {
      client.setQueryData(["manage-course", course.slug], updated);
      client.invalidateQueries({ queryKey: ["manage-courses"] });
      toast.success("Cours enregistré.");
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
      <FormError message={err ? (err.field("status") ?? err.message) : undefined} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          name="title"
          label="Titre"
          required
          defaultValue={course.title}
          error={err?.field("title")}
        />
        <Field
          name="summary"
          label="Résumé (300 caractères)"
          maxLength={300}
          defaultValue={course.summary}
        />
        <div className="space-y-1.5">
          <Label htmlFor="c-level">Niveau</Label>
          <select id="c-level" name="level" defaultValue={course.level} className={selectClass}>
            {Object.entries(LEVEL_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <Field
          name="price"
          label="Prix (€)"
          inputMode="decimal"
          defaultValue={euros(course.price_cents).replace(/\s?€/, "")}
          hint="0 = cours gratuit"
        />
        <div className="space-y-1.5">
          <Label htmlFor="c-venue">Bar partenaire (facultatif)</Label>
          <select
            id="c-venue"
            name="venue_id"
            defaultValue={course.venue_id ?? ""}
            className={selectClass}
          >
            <option value="">Aucun (la part « bar » revient à la plateforme)</option>
            {venues.data?.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} — {v.city}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="c-status">Statut</Label>
          <select id="c-status" name="status" defaultValue={course.status} className={selectClass}>
            {Object.entries(COURSE_STATUS_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="c-description">Description</Label>
        <textarea
          id="c-description"
          name="description"
          rows={4}
          defaultValue={course.description}
          className={areaClass}
        />
      </div>
      <Button type="submit" disabled={save.isPending}>
        Enregistrer le cours
      </Button>
    </form>
  );
}

function LessonEditor({ lesson, onDone }: { lesson: ManagedLesson; onDone: () => void }) {
  const client = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const refresh = () => client.invalidateQueries({ queryKey: ["manage-lessons"] });
  const save = useMutation({
    mutationFn: (data: FormData) =>
      api<ManagedLesson>(`academy/manage/lessons/${lesson.id}`, {
        method: "PATCH",
        json: {
          title: data.get("title"),
          objectives: data.get("objectives"),
          comments: data.get("comments"),
          is_preview: data.get("is_preview") === "on",
          fen_positions: parseFenLines(String(data.get("fen") || "")),
        },
      }),
    onSuccess: () => {
      toast.success("Leçon enregistrée.");
      refresh();
      onDone();
    },
  });
  const uploadPdf = useMutation({
    mutationFn: (file: File) => {
      if (file.size > PDF_MAX_BYTES) throw new ApiError(400, "Le PDF ne doit pas dépasser 20 Mo.");
      const body = new FormData();
      body.append("pdf", file);
      return api(`academy/manage/lessons/${lesson.id}`, { method: "PATCH", body });
    },
    onSuccess: () => {
      toast.success("Support PDF envoyé.");
      refresh();
    },
    onError: (e) => toast.error(errorText(e)),
  });

  /** La vidéo part directement chez Cloudflare Stream (jamais par notre serveur). */
  async function uploadVideo(file: File) {
    setUploading(true);
    try {
      const { upload_url } = await api<{ upload_url: string }>(
        `academy/manage/lessons/${lesson.id}/video-upload`,
        { method: "POST" },
      );
      if (!new URL(upload_url).hostname.endsWith("cloudflarestream.com")) {
        throw new ApiError(0, "Adresse d'envoi inattendue.");
      }
      const body = new FormData();
      body.append("file", file);
      const res = await fetch(upload_url, { method: "POST", body });
      if (!res.ok) throw new ApiError(res.status, "L'envoi de la vidéo a échoué.");
      toast.success("Vidéo envoyée : elle sera disponible après son traitement.");
      refresh();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setUploading(false);
    }
  }

  const err = save.error instanceof ApiError ? save.error : undefined;
  return (
    <form
      className="space-y-3 rounded-lg border bg-background p-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(new FormData(e.currentTarget));
      }}
    >
      <FormError
        message={
          err?.field("fen_positions") ??
          (err && !Object.keys(err.errors).length ? err.message : undefined)
        }
      />
      <Field
        name="title"
        label="Titre de la leçon"
        required
        defaultValue={lesson.title}
        error={err?.field("title")}
      />
      <div className="space-y-1.5">
        <Label htmlFor={`obj-${lesson.id}`}>Objectifs</Label>
        <textarea
          id={`obj-${lesson.id}`}
          name="objectives"
          rows={2}
          defaultValue={lesson.objectives}
          className={areaClass}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`fen-${lesson.id}`}>Positions (une par ligne : FEN | commentaire)</Label>
        <textarea
          id={`fen-${lesson.id}`}
          name="fen"
          rows={4}
          defaultValue={formatFenLines(lesson.fen_positions)}
          className={`${areaClass} font-mono text-xs`}
          spellCheck={false}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`com-${lesson.id}`}>Commentaires</Label>
        <textarea
          id={`com-${lesson.id}`}
          name="comments"
          rows={3}
          defaultValue={lesson.comments}
          className={areaClass}
        />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="is_preview" defaultChecked={lesson.is_preview} />
        Leçon en aperçu gratuit
      </label>
      <div className="flex flex-wrap gap-3 text-sm">
        <label className={buttonVariants({ variant: "outline" })}>
          <UploadIcon aria-hidden /> {lesson.pdf ? "Remplacer le PDF" : "Ajouter un PDF"}
          <input
            type="file"
            accept="application/pdf"
            className="sr-only"
            onChange={(e) => e.target.files?.[0] && uploadPdf.mutate(e.target.files[0])}
          />
        </label>
        <label className={buttonVariants({ variant: "outline" })} aria-disabled={uploading}>
          <UploadIcon aria-hidden />{" "}
          {uploading
            ? "Envoi en cours…"
            : lesson.has_video
              ? "Remplacer la vidéo"
              : "Ajouter une vidéo"}
          <input
            type="file"
            accept="video/*"
            className="sr-only"
            disabled={uploading}
            onChange={(e) => e.target.files?.[0] && uploadVideo(e.target.files[0])}
          />
        </label>
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending}>
          Enregistrer la leçon
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Fermer
        </Button>
      </div>
    </form>
  );
}

function SectionBlock({ section, lessons }: { section: ManagedSection; lessons: ManagedLesson[] }) {
  const client = useQueryClient();
  const [open, setOpen] = useState<number | null>(null);
  const add = useMutation({
    mutationFn: (title: string) =>
      api<ManagedLesson>("academy/manage/lessons", {
        method: "POST",
        json: { section: section.id, title, position: lessons.length + 1, fen_positions: [] },
      }),
    onSuccess: (lesson) => {
      client.invalidateQueries({ queryKey: ["manage-lessons"] });
      setOpen(lesson.id);
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api(`academy/manage/lessons/${id}`, { method: "DELETE" }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["manage-lessons"] }),
    onError: (e) => toast.error(errorText(e)),
  });
  return (
    <div className="rounded-xl border bg-card">
      <h3 className="border-b px-4 py-2 font-heading text-lg">{section.title}</h3>
      <ul className="divide-y">
        {lessons.map((lesson) => (
          <li key={lesson.id} className="space-y-3 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex flex-wrap items-center gap-2">
                {lesson.title}
                {lesson.is_preview ? <Badge variant="outline">Aperçu</Badge> : null}
                {lesson.has_video ? <Badge variant="secondary">Vidéo</Badge> : null}
                {lesson.pdf ? <Badge variant="secondary">PDF</Badge> : null}
                {lesson.fen_positions.length ? (
                  <Badge variant="secondary">{lesson.fen_positions.length} position(s)</Badge>
                ) : null}
              </span>
              <span className="flex gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setOpen(open === lesson.id ? null : lesson.id)}
                >
                  Modifier
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Supprimer la leçon ${lesson.title}`}
                  onClick={() =>
                    window.confirm("Supprimer cette leçon ?") && remove.mutate(lesson.id)
                  }
                >
                  <Trash2Icon />
                </Button>
              </span>
            </div>
            {open === lesson.id ? (
              <LessonEditor lesson={lesson} onDone={() => setOpen(null)} />
            ) : null}
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2 border-t p-3"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const title = String(new FormData(form).get("title") || "").trim();
          if (title) add.mutate(title, { onSuccess: () => form.reset() });
        }}
      >
        <input
          name="title"
          aria-label={`Nouvelle leçon dans ${section.title}`}
          placeholder="Titre de la nouvelle leçon"
          className="h-8 flex-1 rounded-lg border border-input bg-transparent px-2.5 text-sm"
        />
        <Button type="submit" size="sm" disabled={add.isPending}>
          Ajouter
        </Button>
      </form>
    </div>
  );
}

export function CourseEditor({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const client = useQueryClient();
  const course = useQuery({
    queryKey: ["manage-course", slug],
    queryFn: () => api<ManagedCourse>(`academy/manage/courses/${slug}`),
  });
  const courseId = course.data?.id;
  const sections = useQuery({
    queryKey: ["manage-sections", courseId],
    enabled: Boolean(courseId),
    queryFn: () =>
      api<Paginated<ManagedSection>>(`academy/manage/sections?course=${courseId}&page_size=100`),
  });
  const lessons = useQuery({
    queryKey: ["manage-lessons", courseId],
    enabled: Boolean(courseId),
    queryFn: () =>
      api<Paginated<ManagedLesson>>(
        `academy/manage/lessons?section__course=${courseId}&page_size=100`,
      ),
  });
  const addSection = useMutation({
    mutationFn: (title: string) =>
      api("academy/manage/sections", {
        method: "POST",
        json: { course: courseId, title, position: (sections.data?.count ?? 0) + 1 },
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["manage-sections", courseId] }),
    onError: (e) => toast.error(errorText(e)),
  });

  if (course.isPending) return <LoadingState rows={4} />;
  if (course.error) return <ErrorState error={course.error} onRetry={() => course.refetch()} />;
  const c = course.data;

  return (
    <div className="space-y-8">
      <PageHeader
        title={c.title}
        actions={
          <Link href={`/academie/${c.slug}`} className={buttonVariants({ variant: "outline" })}>
            Voir la page du cours
          </Link>
        }
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Informations</CardTitle>
        </CardHeader>
        <CardContent>
          <CourseSettings key={c.slug} course={c} />
        </CardContent>
      </Card>
      <section aria-labelledby="contenu-cours" className="space-y-4">
        <h2 id="contenu-cours" className="text-2xl">
          Sections et leçons
        </h2>
        {sections.isPending || lessons.isPending ? (
          <LoadingState rows={2} />
        ) : sections.error || lessons.error ? (
          <ErrorState
            error={sections.error ?? lessons.error}
            onRetry={() => {
              sections.refetch();
              lessons.refetch();
            }}
          />
        ) : !sections.data.results.length ? (
          <EmptyState
            title="Aucune section"
            description="Commence par créer une section, par exemple « Les bases »."
          />
        ) : (
          sections.data.results.map((section) => (
            <SectionBlock
              key={section.id}
              section={section}
              lessons={lessons.data.results.filter((l) => l.section === section.id)}
            />
          ))
        )}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const title = String(new FormData(form).get("title") || "").trim();
            if (title) addSection.mutate(title, { onSuccess: () => form.reset() });
          }}
        >
          <input
            name="title"
            aria-label="Nouvelle section"
            placeholder="Nouvelle section (ex. Les finales de tours)"
            className="h-9 flex-1 rounded-lg border border-input bg-transparent px-2.5 text-sm"
          />
          <Button type="submit" disabled={addSection.isPending}>
            Ajouter la section
          </Button>
        </form>
      </section>
    </div>
  );
}
