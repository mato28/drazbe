'use client';

import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button';
import { COOKIE_NOTICE_KEY } from '@/lib/cookies';

const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const seen = () => {
  try {
    return localStorage.getItem(COOKIE_NOTICE_KEY) !== null;
  } catch {
    return true; // storage blocked: don't nag on every page
  }
};

/** One-time information that only necessary cookies are used (no consent needed). */
export function CookieNotice() {
  // Hidden on the server and until the browser says it was not dismissed yet.
  const show = !useSyncExternalStore(subscribe, seen, () => true);
  if (!show) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(COOKIE_NOTICE_KEY, new Date().toISOString());
    } catch {
      // ignore: the notice simply comes back next time
    }
    listeners.forEach((fn) => {
      fn();
    });
  };

  return (
    <div
      role="region"
      aria-label="Piškotki"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-[560px] flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-border bg-card px-5 py-4 text-sm shadow-lg sm:inset-x-6 sm:bottom-6"
    >
      <p className="min-w-[220px] flex-1 text-ink-2">
        Uporabljamo samo nujne piškotke, ki omogočajo prijavo. Ne sledimo vam in nimamo oglasov.{' '}
        <Link href="/piskotki" className="font-semibold text-link">
          Več o piškotkih
        </Link>
      </p>
      <Button size="sm" variant="ink" onClick={dismiss}>
        V redu
      </Button>
    </div>
  );
}
