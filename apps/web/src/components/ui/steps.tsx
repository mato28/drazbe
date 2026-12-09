import { Check } from 'lucide-react';
import { Fragment } from 'react';
import { cn } from '@/lib/utils';

/** Numbered step indicator: "① Račun ——— ② Identiteta". `current` is 1-based. */
export function Steps({ steps, current }: { steps: readonly string[]; current: number }) {
  return (
    <ol className="flex items-center gap-2.5">
      {steps.map((label, i) => {
        const n = i + 1;
        const done = n < current;
        const active = n === current;
        return (
          <Fragment key={label}>
            {i > 0 && <li aria-hidden className="h-px flex-1 bg-border" />}
            <li
              aria-current={active ? 'step' : undefined}
              className={cn(
                'flex items-center gap-2 text-sm font-semibold',
                active || done ? 'text-ink' : 'text-subtle',
              )}
            >
              <span
                className={cn(
                  'flex size-[26px] items-center justify-center rounded-full text-[13px]',
                  active && 'bg-brand font-bold text-white',
                  done && 'bg-success-bg text-success',
                  !active && !done && 'border-[1.5px] border-input text-subtle',
                )}
              >
                {done ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : n}
              </span>
              {label}
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}
