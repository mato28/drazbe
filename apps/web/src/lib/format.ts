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
