"use client";

import { MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";

const subscribe = () => () => {};

/** Bascule thème sombre / clair (sombre par défaut). */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  // Le thème n'est connu qu'après hydratation : rendu neutre côté serveur
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const dark = !mounted || resolvedTheme !== "light";
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={dark ? "Passer au thème clair" : "Passer au thème sombre"}
    >
      {dark ? <SunIcon /> : <MoonIcon />}
    </Button>
  );
}
