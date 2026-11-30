"use client";

import { useQuery } from "@tanstack/react-query";
import { BellIcon, LogOutIcon, MenuIcon, UserIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useLogout, useMe } from "@/hooks/use-me";
import { api } from "@/lib/api";
import { ROLE_LABELS } from "@/lib/types";
import { cn } from "@/lib/utils";

import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";

export const NAV = [
  { href: "/tournois", label: "Tournois" },
  { href: "/carte", label: "Carte des bars" },
  { href: "/academie", label: "Académie" },
  { href: "/classements", label: "Classements" },
  { href: "/tarifs", label: "Tarifs" },
];

function NotificationBell() {
  const { data } = useQuery({
    queryKey: ["unread"],
    queryFn: () => api<{ unread: number }>("notifications/inbox/unread"),
    refetchInterval: 60_000,
  });
  const unread = data?.unread ?? 0;
  return (
    <Link
      href="/espace/notifications"
      className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "relative")}
      aria-label={unread ? `Notifications : ${unread} non lue(s)` : "Notifications"}
    >
      <BellIcon />
      {unread ? (
        <span className="absolute -top-0.5 -right-0.5 grid min-w-4 place-items-center rounded-full bg-ruby px-1 text-[10px] font-semibold text-ivory">
          {unread > 9 ? "9+" : unread}
        </span>
      ) : null}
    </Link>
  );
}

function UserArea() {
  const { data: me, isPending } = useMe();
  const logout = useLogout();
  if (isPending) return <Skeleton className="h-8 w-28" />;
  if (!me) {
    return (
      <div className="flex items-center gap-2">
        <Link href="/connexion" className={buttonVariants({ variant: "ghost" })}>
          Connexion
        </Link>
        <Link href="/inscription" className={buttonVariants()}>
          Inscription
        </Link>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1">
      <NotificationBell />
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" aria-label="Mon compte" />}>
          <UserIcon />
          <span className="max-w-32 truncate">{me.first_name || "Mon compte"}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel>
            <span className="block truncate">{me.email}</span>
            <span className="text-xs text-muted-foreground">{ROLE_LABELS[me.role]}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem render={<Link href="/espace" />}>Mon espace</DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/espace/profil" />}>Mon profil</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => logout.mutate()} disabled={logout.isPending}>
            <LogOutIcon /> Se déconnecter
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** Liens principaux ; la page courante dépend de l'URL (rendue sous <Suspense>). */
function NavLinks({ current }: { current?: string }) {
  return (
    <ul className="flex items-center gap-1">
      {NAV.map((item) => (
        <li key={item.href}>
          <Link
            href={item.href}
            aria-current={current?.startsWith(item.href) ? "page" : undefined}
            className={cn(buttonVariants({ variant: "ghost" }), "aria-[current=page]:text-brass")}
          >
            {item.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function CurrentNavLinks() {
  return <NavLinks current={usePathname()} />;
}

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-4 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
      >
        Aller au contenu
      </a>
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
        <Logo />
        <nav aria-label="Navigation principale" className="hidden lg:block">
          <Suspense fallback={<NavLinks />}>
            <CurrentNavLinks />
          </Suspense>
        </nav>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <div className="hidden lg:block">
            <UserArea />
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-expanded={open}
            aria-controls="menu-mobile"
            aria-label={open ? "Fermer le menu" : "Ouvrir le menu"}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <XIcon /> : <MenuIcon />}
          </Button>
        </div>
      </div>
      {open ? (
        <nav id="menu-mobile" aria-label="Navigation mobile" className="border-t lg:hidden">
          <ul className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-3">
            {NAV.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="block rounded-md px-3 py-2.5 hover:bg-muted"
                >
                  {item.label}
                </Link>
              </li>
            ))}
            <li className="pt-2">
              <UserArea />
            </li>
          </ul>
        </nav>
      ) : null}
    </header>
  );
}
