import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SiteHeader } from '@/components/site/site-header';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AuthLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="min-h-dvh num">
      <SiteHeader />
      <main className="wrap flex flex-col gap-6 pt-12 pb-24 [--wrap:520px] wrap-narrow">
        {children}
      </main>
    </div>
  );
}
