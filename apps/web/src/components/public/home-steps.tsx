'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

const STEP_MS = 1000; // 400 ms crossfade + 600 ms hold (Figma "Steps" motion note)

/**
 * "Kako deluje" steps on the navy band. Once the row is half in view, a white highlight runs
 * through the cards and stays on the last one; it runs once per page load. Reduced motion or a
 * hidden tab shows the end state straight away.
 */
export function HomeSteps({ steps }: { steps: readonly { title: string; text: string }[] }) {
  const last = steps.length - 1;
  const ref = useRef<HTMLOListElement>(null);
  const [active, setActive] = useState(-1);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const timers: number[] = [];
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        io.disconnect();
        if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) {
          setActive(last);
          return;
        }
        for (let i = 0; i <= last; i++) {
          timers.push(
            window.setTimeout(
              () => {
                setActive(i);
              },
              200 + i * STEP_MS,
            ),
          );
        }
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      timers.forEach((t) => {
        window.clearTimeout(t);
      });
    };
  }, [last]);

  return (
    <ol ref={ref} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {steps.map((s, i) => {
        const lit = i === active;
        return (
          <li
            key={s.title}
            className={cn(
              'flex gap-4 rounded-[20px] border p-6 transition-colors duration-400 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none',
              lit ? 'border-mist-300 bg-white' : 'border-transparent bg-navy-700',
            )}
          >
            <span
              aria-hidden
              className="w-[60px] shrink-0 pt-[9px] font-display text-[96px] leading-none font-bold text-blue-400 [text-box:trim-both_cap_alphabetic]"
            >
              {i + 1}
            </span>
            <div className="flex min-w-0 flex-col gap-2">
              <h3
                className={cn(
                  'text-xl leading-7 font-bold transition-colors duration-400 motion-reduce:transition-none',
                  lit ? 'text-navy' : 'text-white',
                )}
              >
                {s.title}
              </h3>
              <p
                className={cn(
                  'text-base leading-6 transition-colors duration-400 motion-reduce:transition-none',
                  lit ? 'text-mist-700' : 'text-navy-300',
                )}
              >
                {s.text}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
