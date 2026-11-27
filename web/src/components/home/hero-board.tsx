"use client";

import dynamic from "next/dynamic";
import { useState, useSyncExternalStore } from "react";

import { cn } from "@/lib/utils";

// three.js n'est chargé que si la 3D est réellement affichée (morceau JS séparé)
const ChessScene = dynamic(() => import("./chess-scene"), { ssr: false });

type NavigatorHints = Navigator & {
  deviceMemory?: number;
  connection?: { saveData?: boolean };
};

let cached: boolean | undefined;

/** La 3D n'est affichée que si l'appareil s'y prête et que l'utilisateur l'accepte. */
export function canRender3D(): boolean {
  if (typeof window === "undefined") return false;
  cached ??= detect();
  return cached;
}

function detect(): boolean {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  const nav = navigator as NavigatorHints;
  if (nav.connection?.saveData) return false;
  if (nav.deviceMemory !== undefined && nav.deviceMemory <= 2) return false;
  if (nav.hardwareConcurrency !== undefined && nav.hardwareConcurrency <= 2) return false;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

const noSubscribe = () => () => {};

export function HeroBoard({ fallback }: { fallback: React.ReactNode }) {
  const enabled = useSyncExternalStore(noSubscribe, canRender3D, () => false);
  const [ready, setReady] = useState(false);
  return (
    <div className="relative mx-auto aspect-square w-full max-w-lg">
      <div
        className={cn("absolute inset-0 transition-opacity duration-700", ready && "opacity-0")}
        aria-hidden={ready || undefined}
      >
        {fallback}
      </div>
      {enabled ? (
        <div
          className={cn(
            "absolute inset-0 opacity-0 transition-opacity duration-700",
            ready && "opacity-100",
          )}
        >
          <ChessScene onReady={() => setReady(true)} />
        </div>
      ) : null}
    </div>
  );
}
