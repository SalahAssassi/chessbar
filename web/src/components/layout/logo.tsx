import Link from "next/link";

import { Knight } from "@/components/chess/pieces";

export function Logo() {
  return (
    <Link
      href="/"
      className="flex items-center gap-2 rounded-md pointer-coarse:min-h-11"
      aria-label="ChessBar, accueil"
    >
      <span className="grid size-9 place-items-center rounded-lg bg-brass text-ink">
        <Knight className="size-6" />
      </span>
      <span className="font-heading text-xl font-semibold tracking-tight">
        Chess<span className="text-brass">Bar</span>
      </span>
    </Link>
  );
}
