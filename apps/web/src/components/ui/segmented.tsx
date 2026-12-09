'use client';

import { cn } from '@/lib/utils';

/** Segmented control: grey track (#ECEEF2) with a white active segment. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  size = 'md',
  className,
}: {
  options: readonly { value: T; label: React.ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  /** sm: 14 px labels without side padding, for narrow filter panels. */
  size?: 'sm' | 'md';
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-divider p-1', className)}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => {
              onChange(o.value);
            }}
            className={cn(
              'rounded-[9px] py-2.5 font-medium text-ink-2 outline-none focus-visible:ring-[3px] focus-visible:ring-brand/25',
              size === 'sm' ? 'px-0 text-sm' : 'px-3.5 text-[15px]',
              on && 'bg-card font-semibold text-ink shadow-segment',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
