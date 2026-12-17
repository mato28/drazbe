'use client';

import { useRouter } from 'next/navigation';
import { type SubmitEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageTitle, Panel } from '@/components/ui/panel';
import { DASHBOARD_PATH } from '@/lib/areas';
import { authClient, authErrorMessage } from '@/lib/auth-client';
import { textField } from '@/lib/form';
import { FormError } from './form-error';

export function VerifyEmailForm({ email }: { email: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setPending(true);
    const otp = textField(new FormData(e.currentTarget), 'otp').trim();
    const { error } = await authClient.emailOtp.verifyEmail({ email, otp });
    setPending(false);
    if (error) {
      setError(authErrorMessage(error));
      return;
    }
    router.replace(DASHBOARD_PATH);
    router.refresh();
  }

  async function resend() {
    setError(null);
    const { error } = await authClient.emailOtp.sendVerificationOtp({
      email,
      type: 'email-verification',
    });
    if (error) setError(authErrorMessage(error));
    else setInfo('Poslali smo vam novo kodo.');
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-6">
      <div className="grid gap-2">
        <PageTitle>Potrditev e-poštnega naslova</PageTitle>
        <p className="text-base text-ink-2">
          Na naslov <span className="font-semibold text-ink">{email}</span> smo poslali 6-mestno
          kodo.
        </p>
      </div>
      <Panel>
        <div className="grid gap-1.5">
          <Label htmlFor="otp">Koda</Label>
          <Input
            id="otp"
            name="otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            // Password managers: not a username or password field.
            data-1p-ignore
            data-lpignore="true"
            data-bwignore
            data-form-type="other"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            className="text-xl tracking-[0.5em] num"
          />
        </div>
        <FormError message={error} />
        {info && <p className="text-sm text-subtle">{info}</p>}
      </Panel>
      <Button type="submit" size="lg" disabled={pending} className="h-[56px] w-full text-base">
        {pending ? 'Preverjanje …' : 'Potrdi'}
      </Button>
      <p className="text-center text-[15px] text-subtle">
        <button
          type="button"
          onClick={() => void resend()}
          className="cursor-pointer font-semibold inline-link"
        >
          Pošlji novo kodo
        </button>
      </p>
    </form>
  );
}
