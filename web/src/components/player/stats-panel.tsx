import {
  CloudFogIcon,
  CloudIcon,
  CloudLightningIcon,
  CloudRainIcon,
  SnowflakeIcon,
  SunIcon,
  type LucideIcon,
} from "lucide-react";

import type { PlayerStats, Summary, WeatherCategory } from "@/lib/types";

import { EloChart } from "./elo-chart";

function Tile({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="font-heading text-3xl tabular-nums">{value}</p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function pct(value: number) {
  return `${String(value).replace(".", ",")} %`;
}

const WEATHER_ICONS: Record<WeatherCategory, LucideIcon> = {
  sunny: SunIcon,
  cloudy: CloudIcon,
  fog: CloudFogIcon,
  rain: CloudRainIcon,
  snow: SnowflakeIcon,
  storm: CloudLightningIcon,
};

function ResultsHeader({ first }: { first: string }) {
  return (
    <thead className="text-muted-foreground">
      <tr>
        <th scope="col" className="text-left font-normal">
          <span className="sr-only">{first}</span>
        </th>
        <th scope="col" className="text-right font-normal">
          Parties
        </th>
        <th scope="col" className="text-right font-normal">
          <abbr title="Victoires">V</abbr>
        </th>
        <th scope="col" className="text-right font-normal">
          <abbr title="Nulles">N</abbr>
        </th>
        <th scope="col" className="text-right font-normal">
          <abbr title="Défaites">D</abbr>
        </th>
        <th scope="col" className="text-right font-normal">
          % V
        </th>
      </tr>
    </thead>
  );
}

function SummaryRow({ label, s, icon: Icon }: { label: string; s: Summary; icon?: LucideIcon }) {
  return (
    <tr className="border-t">
      <th scope="row" className="py-2 text-left font-normal">
        <span className="inline-flex items-center gap-2">
          {Icon ? <Icon className="size-4 text-muted-foreground" aria-hidden /> : null}
          {label}
        </span>
      </th>
      <td className="text-right tabular-nums">{s.games}</td>
      <td className="text-right tabular-nums">{s.wins}</td>
      <td className="text-right tabular-nums">{s.draws}</td>
      <td className="text-right tabular-nums">{s.losses}</td>
      <td className="text-right font-medium tabular-nums">{pct(s.win_rate)}</td>
    </tr>
  );
}

/** Statistiques d'un joueur : Elo, résultats par couleur, adversaires, évolution. */
export function StatsPanel({ stats }: { stats: PlayerStats }) {
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Elo" value={stats.rating} hint={`Meilleur : ${stats.peak_rating}`} />
        <Tile label="Parties classées" value={stats.overall.games} />
        <Tile label="Victoires" value={pct(stats.overall.win_rate)} />
        <Tile label="Tournois joués" value={stats.tournaments} />
      </div>
      <section aria-labelledby="evolution" className="rounded-xl border bg-card p-4">
        <h3 id="evolution" className="mb-2 text-lg">
          Évolution de l&apos;Elo
        </h3>
        <EloChart history={stats.history} />
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="overflow-x-auto rounded-xl border bg-card p-4">
          <h3 className="mb-2 text-lg">Résultats</h3>
          <table className="w-full text-sm">
            <ResultsHeader first="Couleur" />
            <tbody>
              <SummaryRow label="Toutes" s={stats.overall} />
              <SummaryRow label="Avec les blancs" s={stats.as_white} />
              <SummaryRow label="Avec les noirs" s={stats.as_black} />
            </tbody>
          </table>
        </section>
        <section className="space-y-3 rounded-xl border bg-card p-4 text-sm">
          <h3 className="text-lg">Adversaires</h3>
          <p>
            <span className="text-muted-foreground">Plus belle victoire : </span>
            {stats.strongest_win
              ? `${stats.strongest_win.name} (${stats.strongest_win.rating})`
              : "pas encore de victoire classée"}
          </p>
          <p>
            <span className="text-muted-foreground">Adversaire le plus fréquent : </span>
            {stats.most_frequent_opponent
              ? `${stats.most_frequent_opponent.name} (${stats.most_frequent_opponent.games} parties)`
              : "—"}
          </p>
        </section>
      </div>
      <section aria-labelledby="meteo" className="overflow-x-auto rounded-xl border bg-card p-4">
        <h3 id="meteo" className="mb-1 text-lg">
          Selon la météo
        </h3>
        <p className="mb-2 text-xs text-muted-foreground">
          Temps qu&apos;il faisait au bar à l&apos;heure du tournoi.
        </p>
        {stats.by_weather.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Pas encore de partie avec la météo enregistrée.
          </p>
        ) : (
          <table className="w-full text-sm">
            <ResultsHeader first="Météo" />
            <tbody>
              {stats.by_weather.map((row) => (
                <SummaryRow
                  key={row.category}
                  label={row.label}
                  s={row}
                  icon={WEATHER_ICONS[row.category]}
                />
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
