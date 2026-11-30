import Link from "next/link";

import { King } from "@/components/chess/pieces";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-4 px-4 py-24 text-center">
      <King className="size-16 text-walnut" />
      <h1 className="text-4xl leading-[1.1] sm:text-5xl">Échec et… page introuvable</h1>
      <p className="text-muted-foreground">Cette page n&apos;existe pas ou a été déplacée.</p>
      <Link href="/" className={buttonVariants()}>
        Retour à l&apos;accueil
      </Link>
    </div>
  );
}
