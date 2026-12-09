import type * as React from 'react';
import { cn } from '@/lib/utils';

/** Design toggle row: label (+ grey description) on the left, 42×24 switch on the right. */
export function SwitchRow({
  label,
  description,
  className,
  ...props
}: Omit<React.ComponentProps<'input'>, 'type'> & {
  label: React.ReactNode;
  description?: React.ReactNode;
}) {
  return (
    <label className={cn('flex cursor-pointer items-center justify-between gap-4', className)}>
      <span>
        <span className="block text-[15px] font-medium">{label}</span>
        {description && <span className="mt-0.5 block text-[13px] text-subtle">{description}</span>}
      </span>
      <span className="relative inline-flex shrink-0">
        <input type="checkbox" role="switch" className="peer sr-only" {...props} />
        <span
          aria-hidden
          className="h-6 w-[42px] rounded-full bg-[#D4D8E0] transition-colors peer-checked:bg-brand peer-focus-visible:ring-[3px] peer-focus-visible:ring-brand/25 peer-disabled:opacity-50"
        />
        <span
          aria-hidden
          className="absolute top-[3px] left-[3px] size-[18px] rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-[18px]"
        />
      </span>
    </label>
  );
}
