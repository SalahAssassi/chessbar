import { readFile } from "node:fs/promises";
import path from "node:path";

import type { Metadata } from "next";

import { PageHeader } from "@/components/states";

export const metadata: Metadata = { title: "Conditions générales d'utilisation et de vente" };

/**
 * Le texte contractuel est fourni par l'éditeur (src/content/cgu.md) : il n'est pas rédigé
 * par l'équipe technique. Lu au build : la page reste statique.
 */
const TEXT = await readFile(path.join(process.cwd(), "src/content/cgu.md"), "utf8").catch(() => "");

export default function TermsPage() {
  const paragraphs = TEXT.split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
      <PageHeader title="Conditions générales" />
      {paragraphs.length ? (
        <div className="space-y-4">
          {paragraphs.map((p, i) =>
            p.startsWith("## ") ? (
              <h2 key={i} className="pt-4 text-2xl">
                {p.slice(3)}
              </h2>
            ) : (
              <p key={i} className="whitespace-pre-line">
                {p}
              </p>
            ),
          )}
        </div>
      ) : (
        <p className="text-muted-foreground">Les conditions générales seront publiées ici.</p>
      )}
    </div>
  );
}
