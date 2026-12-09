import type * as React from 'react';

import { cn } from '@/lib/utils';

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'flex h-12 py-2 file:mr-3 file:border-0 file:bg-transparent file:text-sm file:font-semibold',
        'w-full min-w-0 rounded-lg border border-input bg-card px-3.5 text-base text-ink transition-[color,box-shadow] outline-none placeholder:text-subtle focus-visible:border-brand focus-visible:ring-[3px] focus-visible:ring-brand/20 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger aria-invalid:ring-danger/15',
        className,
      )}
      {...props}
    />
  );
}

export { Input };

/** Input with a unit drawn inside on the right (€, m², %). */
function InputWithSuffix({
  suffix,
  className,
  ...props
}: React.ComponentProps<'input'> & { suffix: string }) {
  return (
    <div className="relative">
      <Input className={cn('pr-10', className)} {...props} />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-[15px] text-subtle"
      >
        {suffix}
      </span>
    </div>
  );
}

export { InputWithSuffix };
