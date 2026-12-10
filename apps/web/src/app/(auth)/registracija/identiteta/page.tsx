import { bidderService } from '@domik/core';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { IdentityForm } from '@/components/bidder/identity-form';
import { PageTitle } from '@/components/ui/panel';
import { Steps } from '@/components/ui/steps';
import { parseSignupBidderType, SIGNUP_BIDDER_TYPE_COOKIE } from '@/lib/signup-intent';
import { serviceContext } from '@/server/services';
import { requireArea } from '@/server/session';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Potrdite identiteto' };

/** Sign-up step 2. Once the profile exists, its page takes over. */
export default async function IdentityPage() {
  const user = await requireArea('bidder', '/registracija/identiteta');
  const o = await bidderService.getOnboarding(serviceContext(), {
    userId: user.id,
    role: user.role,
  });
  if (o.profile && o.missing.length === 0) redirect('/drazitelj/profil');
  const type =
    o.profile?.type ??
    parseSignupBidderType((await cookies()).get(SIGNUP_BIDDER_TYPE_COOKIE)?.value) ??
    'PERSON';

  return (
    <>
      <div>
        <PageTitle>Potrdite identiteto</PageTitle>
        <p className="mt-2 text-base text-subtle">
          Potrebno enkrat, preden lahko sodelujete na dražbah.
        </p>
      </div>
      <Steps steps={['Račun', 'Identiteta']} current={2} />
      <IdentityForm
        type={type}
        fullName={o.profile?.fullName ?? user.name}
        phone={o.phone ?? ''}
        needsId={!o.documents.some((d) => d.kind === 'ID_DOCUMENT')}
      />
    </>
  );
}
