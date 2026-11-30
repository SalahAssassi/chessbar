"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileTextIcon, LoaderIcon, LockIcon, PlayCircleIcon, PuzzleIcon } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { ErrorState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useMe } from "@/hooks/use-me";
import { api, ApiError } from "@/lib/api";
import { euros } from "@/lib/format";
import { goToStripe } from "@/lib/stripe";
import type { CourseDetail } from "@/lib/types";

/** Achat / accès et plan du cours, selon l'utilisateur connecté. */
export function CourseAccess({ slug }: { slug: string }) {
  const params = useSearchParams();
  const client = useQueryClient();
  const { data: me } = useMe();
  const course = useQuery({
    queryKey: ["course", slug, me?.id ?? null],
    queryFn: () => api<CourseDetail>(`academy/courses/${slug}`),
    // Retour de Stripe : l'accès est ouvert par le webhook, on revérifie un moment
    refetchInterval: (q) =>
      params.get("paiement") === "ok" && q.state.data && !q.state.data.has_access ? 2500 : false,
  });
  // Contenu numérique : accès immédiat et renonciation au droit de rétractation (obligatoire)
  const [waiver, setWaiver] = useState(false);
  const announced = useRef(false);
  useEffect(() => {
    if (announced.current || params.get("paiement") !== "ok") return;
    announced.current = true;
    toast.success("Paiement reçu : ton accès au cours s'ouvre dans quelques secondes.");
  }, [params]);

  const buy = useMutation({
    mutationFn: async (free: boolean) => {
      if (free) {
        await api(`academy/courses/${slug}/enroll`, { method: "POST" });
        return;
      }
      const res = await api<{ checkout_url: string }>(`academy/courses/${slug}/checkout`, {
        method: "POST",
        json: { waive_withdrawal: waiver },
      });
      goToStripe(res.checkout_url);
    },
    onSuccess: (_, free) => {
      if (free) {
        toast.success("Bienvenue dans ce cours !");
        client.invalidateQueries({ queryKey: ["course", slug] });
      }
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Action impossible."),
  });

  if (course.isPending) return <LoadingState rows={3} />;
  if (course.error) return <ErrorState error={course.error} onRetry={() => course.refetch()} />;
  const c = course.data;

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
      <section aria-labelledby="programme" className="space-y-4">
        <h2 id="programme" className="text-2xl">
          Programme
        </h2>
        {c.sections.map((section) => (
          <div key={section.id} className="rounded-xl surface">
            <h3 className="border-b px-4 py-2 font-heading text-lg">{section.title}</h3>
            <ul className="divide-y">
              {section.lessons.map((lesson) => {
                const open = c.has_access || lesson.is_preview;
                const content = (
                  <>
                    <span className="flex items-center gap-2">
                      {open ? (
                        <PlayCircleIcon className="size-4 text-brass" aria-hidden />
                      ) : (
                        <LockIcon
                          className="size-4 text-muted-foreground"
                          aria-label="Verrouillée"
                        />
                      )}
                      {lesson.title}
                      {lesson.is_preview && !c.has_access ? (
                        <Badge variant="outline">Aperçu</Badge>
                      ) : null}
                    </span>
                    <span className="flex items-center gap-3 text-xs text-muted-foreground">
                      {lesson.has_pdf ? (
                        <span className="flex items-center gap-1">
                          <FileTextIcon className="size-3.5" aria-hidden /> PDF
                        </span>
                      ) : null}
                      {lesson.positions_count ? (
                        <span className="flex items-center gap-1">
                          <PuzzleIcon className="size-3.5" aria-hidden /> {lesson.positions_count}
                        </span>
                      ) : null}
                    </span>
                  </>
                );
                return (
                  <li key={lesson.id}>
                    {open ? (
                      <Link
                        href={`/academie/${slug}/lecons/${lesson.id}`}
                        className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/40"
                      >
                        {content}
                      </Link>
                    ) : (
                      <div className="flex items-center justify-between gap-3 px-4 py-3 text-muted-foreground">
                        {content}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </section>
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <Card>
          <CardHeader>
            <CardTitle className="font-heading text-3xl">
              {c.price_cents ? euros(c.price_cents) : "Gratuit"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {c.has_access ? (
              <p className="font-medium text-success">Tu as accès à ce cours.</p>
            ) : !me ? (
              <Link
                href={`/connexion?suivant=${encodeURIComponent(`/academie/${slug}`)}`}
                className={buttonVariants({ size: "lg", className: "w-full" })}
              >
                Me connecter pour accéder au cours
              </Link>
            ) : (
              <>
                {c.price_cents ? (
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={waiver}
                      onChange={(e) => setWaiver(e.target.checked)}
                    />
                    <span>
                      Je demande l&apos;accès immédiat au cours et je renonce à mon droit de
                      rétractation de 14 jours (
                      <Link href="/cgu" className="text-link underline" target="_blank">
                        CGV, article 9
                      </Link>
                      ).
                    </span>
                  </label>
                ) : null}
                <Button
                  size="lg"
                  className="w-full"
                  disabled={buy.isPending || (c.price_cents > 0 && !waiver)}
                  onClick={() => buy.mutate(c.price_cents === 0)}
                >
                  {buy.isPending ? <LoaderIcon className="animate-spin" aria-hidden /> : null}
                  {c.price_cents ? "Acheter le cours" : "Suivre ce cours gratuitement"}
                </Button>
              </>
            )}
            <p className="text-xs text-muted-foreground">
              Accès illimité aux vidéos, supports PDF et positions commentées.
              {c.venue ? ` Cours proposé avec ${c.venue.name} (${c.venue.city}).` : ""}
            </p>
          </CardContent>
        </Card>
      </aside>
    </div>
  );
}
