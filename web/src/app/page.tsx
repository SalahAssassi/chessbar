import { GraduationCapIcon, MapPinIcon, TrophyIcon } from "lucide-react";
import Link from "next/link";

import { HeroBoard } from "@/components/home/hero-board";
import { StaticBoard } from "@/components/home/static-board";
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
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 md:py-24 lg:grid-cols-2">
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
        <HeroBoard fallback={<StaticBoard />} />
      </section>
      <section aria-labelledby="pourquoi" className="mx-auto max-w-6xl px-4 pb-16">
        <h2 id="pourquoi" className="sr-only">
          Pourquoi ChessBar
        </h2>
        <ul className="reveal-stagger grid gap-6 md:grid-cols-3">
          {FEATURES.map((feature) => (
            <li key={feature.title} className="reveal rounded-xl surface p-6">
              <feature.icon className="mb-3 size-7 text-brass" aria-hidden />
              <h3 className="mb-2 text-xl">{feature.title}</h3>
              <p className="leading-relaxed text-muted-foreground">{feature.text}</p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
