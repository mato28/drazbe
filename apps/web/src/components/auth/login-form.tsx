'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type SubmitEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageTitle, Panel } from '@/components/ui/panel';
import { DASHBOARD_PATH } from '@/lib/areas';
import { authClient, authErrorMessage } from '@/lib/auth-client';
import { textField } from '@/lib/form';
import { TRUSTEE_ACCESS_PATH } from '@/lib/site';
import { FormError } from './form-error';

export function LoginForm({ next }: { next: string | null }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const form = new FormData(e.currentTarget);
    const email = textField(form, 'email');
    const { error } = await authClient.signIn.email({
      email,
      password: textField(form, 'password'),
    });
    setPending(false);

    if (error?.code === 'EMAIL_NOT_VERIFIED') {
      // A new code has been sent on this sign-in attempt.
      router.push(`/potrditev?email=${encodeURIComponent(email)}`);
      return;
    }
    if (error) {
      setError(authErrorMessage(error));
      return;
    }
    router.replace(next ?? DASHBOARD_PATH);
    router.refresh();
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-6">
      <PageTitle>Prijava</PageTitle>
      <Panel>
        <div className="grid gap-1.5">
          <Label htmlFor="email">E-pošta</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="ime@primer.si"
            required
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="password">Geslo</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </div>
        <Link href="/pozabljeno-geslo" className="-mt-1.5 w-fit text-sm font-semibold inline-link">
          Pozabljeno geslo?
        </Link>
        <FormError message={error} />
      </Panel>
      <Button type="submit" size="lg" disabled={pending} className="h-[56px] w-full text-base">
        {pending ? 'Prijavljanje …' : 'Prijava'}
      </Button>
      {next?.startsWith('/upravitelj') ? (
        // Trustee accounts are opened by the operator (licence check), not by self-registration.
        <p className="text-center text-[15px] text-subtle">
          Ste stečajni upravitelj brez računa?{' '}
          <Link href={TRUSTEE_ACCESS_PATH} className="font-semibold inline-link">
            Zaprosite za dostop
          </Link>
        </p>
      ) : (
        <p className="text-center text-[15px] text-subtle">
          Nimate računa?{' '}
          <Link href="/registracija" className="font-semibold inline-link">
            Odprite račun
          </Link>
        </p>
      )}
    </form>
  );
}
