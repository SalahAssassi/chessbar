const euroFormatter = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });

/** 1599 → « 15,99 € ». Les montants de l'API sont toujours en centimes. */
export function euros(cents: number): string {
  return euroFormatter.format(cents / 100);
}

const dateTime = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

const shortDate = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Europe/Paris",
});

export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}

export function formatDate(iso: string): string {
  return shortDate.format(new Date(iso));
}

const dayOfMonth = new Intl.DateTimeFormat("fr-FR", { day: "numeric", timeZone: "Europe/Paris" });
const monthShort = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "Europe/Paris" });

/** Pastille de calendrier : { day: "7", month: "déc." } (heure de Paris). */
export function dateParts(iso: string): { day: string; month: string } {
  const date = new Date(iso);
  return { day: dayOfMonth.format(date), month: monthShort.format(date) };
}

export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count > 1 ? pluralForm : singular}`;
}

/** « 5,50 » ou « 5.5 » → 550 centimes ; `null` si la saisie n'est pas un montant valide. */
export function parseEuros(input: string): number | null {
  const normalized = input.trim().replace(/\s|€/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 100);
}

export const PLATFORM_TZ = "Europe/Paris";

/** Décalage (ms) du fuseau `timeZone` par rapport à UTC à l'instant `utcMs`. */
function tzOffset(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return asUtc - utcMs;
}

/**
 * Saisie « AAAA-MM-JJTHH:MM » interprétée à l'heure de Paris (pas du navigateur),
 * pour qu'un tournoi à 19h30 soit à 19h30 au bar, d'où que l'on saisisse.
 */
export function parisInputToIso(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) throw new Error("Date invalide");
  const [, y, mo, d, h, mi] = match.map(Number);
  const naive = Date.UTC(y, mo - 1, d, h, mi);
  let utc = naive - tzOffset(naive, PLATFORM_TZ);
  utc = naive - tzOffset(utc, PLATFORM_TZ); // seconde passe : changement d'heure
  return new Date(utc).toISOString();
}

/** Valeur pour <input type="datetime-local">, à l'heure de Paris. */
export function toParisInput(iso: string): string {
  const local = new Date(new Date(iso).getTime() + tzOffset(new Date(iso).getTime(), PLATFORM_TZ));
  return local.toISOString().slice(0, 16);
}

/** Mois courant au format AAAA-MM (filtres des rapports). */
export function monthValue(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}
