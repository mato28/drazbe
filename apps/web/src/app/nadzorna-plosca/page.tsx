import { bidderService, homeAreaFor } from '@domik/core';
import { redirect } from 'next/navigation';
import { AREA_PATH, LOGIN_PATH } from '@/lib/areas';
import { serviceContext } from '@/server/services';
import { getSessionUser } from '@/server/session';

export const dynamic = 'force-dynamic';

/** Sends a signed-in user to the home of their role. */
export default async function DashboardRedirect() {
  const user = await getSessionUser();
  if (!user) redirect(LOGIN_PATH);
  // A new bidder continues with sign-up step 2 ("Potrdite identiteto").
  if (user.role === 'BIDDER') {
    const o = await bidderService.getOnboarding(serviceContext(), {
      userId: user.id,
      role: user.role,
    });
    if (!o.profile) redirect('/registracija/identiteta');
  }
  redirect(AREA_PATH[homeAreaFor(user.role)]);
}
