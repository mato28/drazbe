import type * as React from 'react';
import { cn } from '@/lib/utils';

/** White content card from the design: 1 px border, 20 px radius, no shadow. */
export function Panel({ className, ...props }: React.ComponentProps<'section'>) {
  return (
    <section
      className={cn('flex flex-col gap-4 rounded-3xl border border-border bg-card p-6', className)}
      {...props}
    />
  );
}

/** Page heading used on public, auth and account pages. */
export function PageTitle({ className, ...props }: React.ComponentProps<'h1'>) {
  return (
    <h1
      className={cn(
        'm-0 text-[clamp(30px,4vw,38px)] leading-[1.1] font-bold tracking-[-1.1px] text-ink',
        className,
      )}
      {...props}
    />
  );
}
