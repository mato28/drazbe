const stamp = new Intl.DateTimeFormat('sl-SI', {
  timeZone: 'Europe/Ljubljana',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  fractionalSecondDigits: 3,
});
/** Server time with milliseconds, Europe/Ljubljana. */
export const formatTimestamp = (d: Date): string => stamp.format(d);
