import { DISPLAY_TIME_ZONE, formatCents } from '@domik/shared';

/** List-style euro amount: "162.000 €" (cents only when there are any). */
export function formatEuros(cents: bigint | string): string {
  const value = typeof cents === 'string' ? BigInt(cents) : cents;
  return value % 100n === 0n ? formatCents(value).replace(',00 €', ' €') : formatCents(value);
}

const dayMonth = new Intl.DateTimeFormat('sl-SI', {
  timeZone: DISPLAY_TIME_ZONE,
  day: 'numeric',
  month: 'numeric',
});

/** Short date "15. 12." (Europe/Ljubljana). */
export function formatDayMonth(date: Date | string): string {
  return dayMonth.format(typeof date === 'string' ? new Date(date) : date).replace(/\s+/g, ' ');
}

/** "še 2 h 14 min", "še 1 dan", "še 3 dni" — time left until `until` (null when past). */
export function formatTimeLeft(until: Date | string, now: Date = new Date()): string | null {
  const min = Math.floor((new Date(until).getTime() - now.getTime()) / 60_000);
  if (min < 0) return null;
  const days = Math.floor(min / 1440);
  if (days >= 1) return `še ${days} ${days === 1 ? 'dan' : days === 2 ? 'dneva' : 'dni'}`;
  const h = Math.floor(min / 60);
  return h > 0 ? `še ${h} h ${min % 60} min` : `še ${min} min`;
}

/** "1 ponudba", "2 ponudbi", "3 ponudbe", "5 ponudb" (Slovenian dual and plural). */
export function formatBidCount(n: number): string {
  const r = n % 100;
  const word =
    r === 1 ? 'ponudba' : r === 2 ? 'ponudbi' : r === 3 || r === 4 ? 'ponudbe' : 'ponudb';
  return `${n} ${word}`;
}
