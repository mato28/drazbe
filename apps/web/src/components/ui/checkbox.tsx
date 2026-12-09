import { Check } from 'lucide-react';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/** Native checkbox drawn as the design's 22 px rounded box. */
export function Checkbox({ className, ...props }: Omit<React.ComponentProps<'input'>, 'type'>) {
  return (
    <span className={cn('relative inline-flex size-[22px] shrink-0', className)}>
      <input
        type="checkbox"
        className="peer size-[22px] cursor-pointer appearance-none rounded-[6px] border-[1.5px] border-[#C9CED8] bg-card outline-none checked:border-brand checked:bg-brand focus-visible:ring-[3px] focus-visible:ring-brand/25 disabled:cursor-not-allowed disabled:opacity-50"
        {...props}
      />
      <Check
        aria-hidden
        strokeWidth={3}
        className="pointer-events-none absolute inset-0 m-auto hidden size-3.5 text-white peer-checked:block"
      />
    </span>
  );
}

/** Checkbox with a text label beside it (15 px, as in the design's consent rows). */
export function CheckboxRow({
  children,
  className,
  ...props
}: Omit<React.ComponentProps<'input'>, 'type'> & { children: React.ReactNode }) {
  return (
    <label className={cn('flex gap-3 text-[15px] leading-[1.45] text-ink', className)}>
      <Checkbox {...props} />
      <span>{children}</span>
    </label>
  );
}
