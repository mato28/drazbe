'use client';

import { useId, useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * FAQ accordion (Figma "FAQ Item", Light). Items open independently; the answer grows with a
 * grid-rows transition and the plus turns into a minus as its vertical bar rotates flat.
 */
export function HomeFaq({ items }: { items: readonly { q: string; a: string }[] }) {
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set([0]));
  const id = useId();

  return (
    <div className="flex flex-col gap-2.5">
      {items.map((f, i) => {
        const isOpen = open.has(i);
        const answerId = `${id}-${String(i)}`;
        return (
          <div
            key={f.q}
            className={cn(
              'rounded-2xl border border-mist-300 bg-white px-[22px] py-5 transition-shadow ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none',
              isOpen ? 'shadow-md duration-200' : 'duration-150',
            )}
          >
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={answerId}
              onClick={() => {
                setOpen((prev) => {
                  const next = new Set(prev);
                  if (next.has(i)) next.delete(i);
                  else next.add(i);
                  return next;
                });
              }}
              className="flex w-full items-center justify-between gap-4 rounded-md text-left text-lg leading-[26px] font-semibold text-navy outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {f.q}
              <svg aria-hidden viewBox="0 0 20 20" className="size-5 shrink-0 text-blue-500">
                <path d="M4 10h12" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
                <path
                  d="M10 4v12"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  className={cn(
                    'origin-center transition-transform duration-200 ease-[cubic-bezier(0.2,0,0,1)] [transform-box:fill-box] motion-reduce:transition-none',
                    isOpen && 'rotate-90',
                  )}
                />
              </svg>
            </button>
            <div
              id={answerId}
              inert={!isOpen}
              className={cn(
                'grid transition-[grid-template-rows,opacity] ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none',
                isOpen
                  ? 'grid-rows-[1fr] opacity-100 duration-200'
                  : 'grid-rows-[0fr] opacity-0 duration-150',
              )}
            >
              <div className="overflow-hidden">
                <p className="pt-2.5 text-base leading-6 text-mist-700">{f.a}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
