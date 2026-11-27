import { GraduationCapIcon, MapPinIcon, TrophyIcon } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";

const FEATURES = [
  {
    icon: MapPinIcon,
    title: "Des tournois près de chez toi",
    text: "Blitz, rapide ou cadence lente : chaque semaine, un nouveau bar partenaire accueille un tournoi.",
  },
  {
    icon: TrophyIcon,
    title: "Un Elo qui compte",
    text: "Chaque partie fait évoluer ton classement, par ville, par bar et par saison.",
  },
  {
    icon: GraduationCapIcon,
    title: "L'académie",
    text: "Des cours vidéo et des supports PDF par des formateurs, avec les positions à rejouer.",
  },
];

export default function HomePage() {
  return (
    <>
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 md:grid-cols-2 md:py-24">
        <div className="space-y-6">
          <p className="text-sm font-semibold tracking-widest text-brass uppercase">
            Échecs · bars · communauté
          </p>
          <h1 className="text-4xl leading-tight sm:text-5xl lg:text-6xl">
            Joue aux échecs là où l&apos;on se retrouve.
          </h1>
          <p className="max-w-xl text-lg text-muted-foreground">
            ChessBar organise des tournois d&apos;échecs dans des bars et cafés partenaires. Réserve
            ta place, joue, et grimpe au classement.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/tournois" className={buttonVariants({ size: "lg" })}>
              Voir les prochains tournois
            </Link>
            <Link href="/carte" className={buttonVariants({ size: "lg", variant: "outline" })}>
              Trouver un bar
            </Link>
          </div>
        </div>
        <div
          aria-hidden
          className="mx-auto grid aspect-square w-full max-w-md grid-cols-8 overflow-hidden rounded-2xl border border-walnut/60 shadow-2xl"
        >
          {Array.from({ length: 64 }, (_, i) => (
            <div key={i} className={(Math.floor(i / 8) + i) % 2 === 0 ? "bg-ivory" : "bg-walnut"} />
          ))}
        </div>
      </section>
      <section aria-labelledby="pourquoi" className="mx-auto max-w-6xl px-4 pb-16">
        <h2 id="pourquoi" className="sr-only">
          Pourquoi ChessBar
        </h2>
        <ul className="grid gap-6 md:grid-cols-3">
          {FEATURES.map((feature) => (
            <li key={feature.title} className="rounded-xl border bg-card p-6">
              <feature.icon className="mb-3 size-7 text-brass" aria-hidden />
              <h3 className="mb-2 text-xl">{feature.title}</h3>
              <p className="text-muted-foreground">{feature.text}</p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
