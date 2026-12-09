import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SiteHeader } from '@/components/site/site-header';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AuthLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="min-h-dvh num">
      <SiteHeader />
      <main className="mx-auto flex max-w-[520px] flex-col gap-6 px-[clamp(16px,4vw,24px)] pt-12 pb-24">
        {children}
      </main>
    </div>
  );
}
