import Link from 'next/link';
import { cn } from '@/lib/utils';

/** Text logo: "Slo" navy + "bid" blue + red dot (Figma usage map: logo dot = Error/500). */
export function Logo({ className, href = '/' }: { className?: string; href?: string }) {
  return (
    <Link
      href={href}
      aria-label="Slobid"
      className={cn(
        'flex items-baseline font-display text-2xl leading-none font-bold tracking-[-0.8px] text-ink',
        className,
      )}
    >
      Slo<span className="text-brand">bid</span>
      <span aria-hidden className="ml-0.5 inline-block size-1.5 rounded-full bg-red-500" />
    </Link>
  );
}

/** Two-letter initials for the account avatar. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '';
  return `${first}${last}`.toUpperCase();
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-[30px] shrink-0 items-center justify-center rounded-full bg-brand-tint text-[13px] font-bold text-link',
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
