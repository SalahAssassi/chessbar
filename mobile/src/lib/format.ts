/** Formats français partagés avec le site (web/src/lib/format.ts), heure de Paris. */

const TZ = 'Europe/Paris';

const euroFormatter = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });

/** 1599 → « 15,99 € ». Les montants de l'API sont toujours en centimes. */
export function euros(cents: number): string {
  return euroFormatter.format(cents / 100);
}

/** 0 → « Gratuit », sinon le prix en euros. */
export function priceLabel(cents: number): string {
  return cents === 0 ? 'Gratuit' : euros(cents);
}

const dateTime = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: TZ,
});

const dayFormat = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: TZ,
});

const dayOfMonth = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', timeZone: TZ });
const monthShort = new Intl.DateTimeFormat('fr-FR', { month: 'short', timeZone: TZ });

export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}

const shortDate = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: TZ,
});

/** « 30 nov. 2026 » (heure de Paris). */
export function formatDate(iso: string): string {
  return shortDate.format(new Date(iso));
}

/** « lundi 30 novembre » (heure de Paris). */
export function formatDay(iso: string): string {
  return dayFormat.format(new Date(iso));
}

/** Pastille de calendrier : { day: "7", month: "déc." } (heure de Paris). */
export function dateParts(iso: string): { day: string; month: string } {
  const date = new Date(iso);
  return { day: dayOfMonth.format(date), month: monthShort.format(date) };
}

export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count > 1 ? pluralForm : singular}`;
}

/** 2.5 → « 2,5 » ; 3 → « 3 ». */
export function formatPoints(points: number): string {
  return Number.isInteger(points) ? String(points) : String(points).replace('.', ',');
}
