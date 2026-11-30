"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

import { formatDate } from "@/lib/format";

type Point = { played_at: string; rating: number };

/** Largeur de dessin maximale ; en dessous, le graphique suit la largeur réelle
 *  pour que les textes gardent leur taille (11 px) sur téléphone. */
const WIDTH = 640;
const MIN_WIDTH = 280;
const HEIGHT = 220;
const PAD = { top: 16, right: 56, bottom: 28, left: 44 };

/** Graduations « rondes » de l'axe vertical (pas de 25, 50, 100…). */
export function niceTicks(min: number, max: number, count = 4): number[] {
  const span = Math.max(max - min, 1);
  const raw = span / count;
  const step = [10, 25, 50, 100, 200, 250, 500].find((s) => s >= raw) ?? 1000;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step; v += step) {
    ticks.push(v);
    if (v >= max) break;
  }
  return ticks;
}

/**
 * Évolution de l'Elo : une seule série (le titre la nomme, pas de légende),
 * réticule + infobulle au survol et au clavier, tableau des valeurs en alternative.
 */
export function EloChart({ history }: { history: Point[] }) {
  const id = useId();
  const svg = useRef<SVGSVGElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const [width, setWidth] = useState(WIDTH);

  useEffect(() => {
    const box = svg.current?.parentElement;
    if (!box || !("ResizeObserver" in window)) return;
    const observer = new ResizeObserver(([entry]) => {
      const available = Math.round(entry.contentRect.width);
      setWidth(Math.max(MIN_WIDTH, Math.min(WIDTH, available)));
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const geometry = useMemo(() => {
    const ratings = history.map((p) => p.rating);
    const ticks = niceTicks(Math.min(...ratings), Math.max(...ratings));
    const yMin = ticks[0];
    const yMax = ticks[ticks.length - 1];
    const innerW = width - PAD.left - PAD.right;
    const innerH = HEIGHT - PAD.top - PAD.bottom;
    const x = (i: number) =>
      PAD.left + (history.length === 1 ? innerW / 2 : (i / (history.length - 1)) * innerW);
    const y = (v: number) => PAD.top + innerH - ((v - yMin) / (yMax - yMin || 1)) * innerH;
    const path = history.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.rating)}`).join(" ");
    return { ticks, x, y, path };
  }, [history, width]);

  if (history.length < 2) {
    return (
      <p className="text-sm text-muted-foreground">
        L&apos;évolution de ton Elo s&apos;affichera après deux parties classées.
      </p>
    );
  }

  const { ticks, x, y, path } = geometry;
  const last = history.length - 1;
  const point = active === null ? null : history[active];

  function onPointerMove(event: React.PointerEvent<SVGSVGElement>) {
    const box = svg.current?.getBoundingClientRect();
    if (!box) return;
    const ratio = (event.clientX - box.left) / box.width;
    const position = ratio * width;
    let nearest = 0;
    for (let i = 1; i < history.length; i++) {
      if (Math.abs(x(i) - position) < Math.abs(x(nearest) - position)) nearest = i;
    }
    setActive(nearest);
  }

  function onKeyDown(event: React.KeyboardEvent<SVGSVGElement>) {
    if (event.key === "ArrowRight") setActive((a) => Math.min((a ?? -1) + 1, last));
    else if (event.key === "ArrowLeft") setActive((a) => Math.max((a ?? last + 1) - 1, 0));
    else return;
    event.preventDefault();
  }

  return (
    <figure className="space-y-2">
      <div className="relative">
        <svg
          ref={svg}
          viewBox={`0 0 ${width} ${HEIGHT}`}
          className="h-auto w-full touch-none select-none"
          role="img"
          aria-labelledby={`${id}-titre`}
          tabIndex={0}
          onPointerMove={onPointerMove}
          onPointerLeave={() => setActive(null)}
          onKeyDown={onKeyDown}
          onBlur={() => setActive(null)}
        >
          <title id={`${id}-titre`}>
            {`Évolution de l'Elo : de ${history[0].rating} à ${history[last].rating} sur ${history.length} parties`}
          </title>
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={y(t)}
                y2={y(t)}
                className="stroke-border"
                strokeWidth={1}
              />
              <text
                x={PAD.left - 8}
                y={y(t)}
                textAnchor="end"
                dominantBaseline="middle"
                className="fill-muted-foreground text-[11px] tabular-nums"
              >
                {t}
              </text>
            </g>
          ))}
          <text x={PAD.left} y={HEIGHT - 6} className="fill-muted-foreground text-[11px]">
            {formatDate(history[0].played_at)}
          </text>
          <text
            x={width - PAD.right}
            y={HEIGHT - 6}
            textAnchor="end"
            className="fill-muted-foreground text-[11px]"
          >
            {formatDate(history[last].played_at)}
          </text>
          <path
            d={path}
            fill="none"
            className="stroke-chart-line"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {/* Étiquette directe sur la dernière valeur seulement */}
          <circle cx={x(last)} cy={y(history[last].rating)} r={4} className="fill-chart-line" />
          <text
            x={x(last) + 8}
            y={y(history[last].rating)}
            dominantBaseline="middle"
            className="fill-foreground text-[12px] font-semibold tabular-nums"
          >
            {history[last].rating}
          </text>
          {point && active !== null ? (
            <g aria-hidden>
              <line
                x1={x(active)}
                x2={x(active)}
                y1={PAD.top}
                y2={HEIGHT - PAD.bottom}
                className="stroke-muted-foreground"
                strokeDasharray="3 3"
              />
              <circle
                cx={x(active)}
                cy={y(point.rating)}
                r={5}
                className="fill-chart-line stroke-card"
                strokeWidth={2}
              />
            </g>
          ) : null}
        </svg>
        {point && active !== null ? (
          <div
            role="status"
            className="pointer-events-none absolute top-0 rounded-md border bg-popover px-2 py-1 text-xs shadow-md"
            style={{
              left: `${(x(active) / width) * 100}%`,
              transform: `translateX(${active > last / 2 ? "-105%" : "5%"})`,
            }}
          >
            <span className="block text-muted-foreground">{formatDate(point.played_at)}</span>
            <span className="font-semibold tabular-nums">Elo {point.rating}</span>
          </div>
        ) : null}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer py-1 text-muted-foreground pointer-coarse:py-3">
          Voir les valeurs
        </summary>
        <table className="mt-2 w-full max-w-sm">
          <thead>
            <tr className="text-left text-muted-foreground">
              <th scope="col">Date</th>
              <th scope="col" className="text-right">
                Elo
              </th>
            </tr>
          </thead>
          <tbody>
            {history.map((p, i) => (
              <tr key={i} className="border-t">
                <td>{formatDate(p.played_at)}</td>
                <td className="text-right tabular-nums">{p.rating}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
