import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { identityReviewService } from '@domik/core';
import { AreaShell } from '@/components/area-shell';
import { serviceContext } from '@/server/services';
import { requireArea } from '@/server/session';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function Layout({ children }: Readonly<{ children: ReactNode }>) {
  const user = await requireArea('trustee', '/upravitelj');
  const pending = await identityReviewService
    .countPendingIdentities(serviceContext(), { userId: user.id, role: user.role })
    .catch(() => 0); // a trustee profile not set up yet: the pages explain that
  return (
    <AreaShell user={user} badges={{ '/upravitelj/identitete': pending }}>
      {children}
    </AreaShell>
  );
}
