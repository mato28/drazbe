import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type PillTone = 'brand' | 'success' | 'warning' | 'danger' | 'neutral';

const TONE: Record<PillTone, string> = {
  brand: 'bg-brand-tint text-link',
  success: 'bg-success-bg text-success',
  warning: 'bg-warning-bg text-warning',
  danger: 'bg-danger-bg text-danger',
  neutral: 'bg-hover text-ink-2',
};

/** Status pill with a leading dot (design: 999 px radius, 13 px semibold). */
export function Pill({
  tone,
  className,
  children,
}: {
  tone: PillTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] leading-none font-semibold whitespace-nowrap',
        TONE[tone],
        className,
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

/** Small amber count ("Čakajo varščine"), or a grey dash for zero. */
export function CountBadge({ n }: { n: number }) {
  return n > 0 ? (
    <span className="inline-flex min-w-6 justify-center rounded-sm bg-warning-bg px-2 py-[3px] text-sm font-bold text-warning">
      {n}
    </span>
  ) : (
    <span className="text-subtle">–</span>
  );
}
