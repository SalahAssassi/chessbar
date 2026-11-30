import Link from "next/link";

import { Logo } from "./logo";

const LINKS = [
  { href: "/devenir-partenaire", label: "Devenir bar partenaire" },
  { href: "/devenir-organisateur", label: "Devenir organisateur" },
  { href: "/mentions-legales", label: "Mentions légales" },
  { href: "/cgu", label: "CGU / CGV" },
  { href: "/confidentialite", label: "Confidentialité" },
];

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t bg-card/40">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-sm space-y-3">
          <Logo />
          <p className="text-sm text-muted-foreground">
            Des tournois d&apos;échecs dans les bars et cafés partenaires, partout en Europe.
          </p>
        </div>
        <nav aria-label="Liens utiles">
          <ul className="grid grid-cols-1 gap-x-10 gap-y-2.5 text-sm sm:grid-cols-2 pointer-coarse:gap-y-0">
            {LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="text-muted-foreground transition-colors hover:text-brass pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <p className="border-t py-4 text-center text-xs text-muted-foreground">
        © ChessBar — tous droits réservés
      </p>
    </footer>
  );
}
