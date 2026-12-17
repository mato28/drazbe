'use client';

import Link from 'next/link';
import { type SubmitEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageTitle, Panel } from '@/components/ui/panel';
import { authClient, authErrorMessage } from '@/lib/auth-client';
import { textField } from '@/lib/form';
import { FormError } from './form-error';

type Step = 'email' | 'code' | 'done';

/** Password reset with a 6-digit code sent by email (Better Auth email OTP). */
export function ResetPasswordForm() {
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function request(address: string) {
    setError(null);
    setPending(true);
    const { error } = await authClient.emailOtp.requestPasswordReset({ email: address });
    setPending(false);
    if (error) {
      setError(authErrorMessage(error));
      return false;
    }
    return true;
  }

  async function onEmail(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const address = textField(new FormData(e.currentTarget), 'email').trim();
    if (await request(address)) {
      setEmail(address);
      setStep('code');
    }
  }

  async function onReset(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = textField(form, 'password');
    if (password !== textField(form, 'password2')) {
      setError('Gesli se ne ujemata.');
      return;
    }
    setError(null);
    setPending(true);
    const { error } = await authClient.emailOtp.resetPassword({
      email,
      otp: textField(form, 'otp').trim(),
      password,
    });
    setPending(false);
    if (error) {
      setError(authErrorMessage(error));
      return;
    }
    setStep('done');
  }

  if (step === 'done') {
    return (
      <div className="flex flex-col gap-6">
        <PageTitle>Geslo je spremenjeno</PageTitle>
        <p className="text-base text-ink-2">Z novim geslom se zdaj lahko prijavite.</p>
        <Button asChild size="lg" className="h-[56px] w-full text-base">
          <Link href="/prijava">Prijava</Link>
        </Button>
      </div>
    );
  }

  if (step === 'email') {
    return (
      <form onSubmit={(e) => void onEmail(e)} className="flex flex-col gap-6">
        <div className="grid gap-2">
          <PageTitle>Pozabljeno geslo</PageTitle>
          <p className="text-base text-ink-2">
            Vpišite e-pošto svojega računa. Poslali vam bomo kodo za nastavitev novega gesla.
          </p>
        </div>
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
          <FormError message={error} />
        </Panel>
        <Button type="submit" size="lg" disabled={pending} className="h-[56px] w-full text-base">
          {pending ? 'Pošiljanje …' : 'Pošlji kodo'}
        </Button>
        <p className="text-center text-[15px] text-subtle">
          <Link href="/prijava" className="font-semibold inline-link">
            Nazaj na prijavo
          </Link>
        </p>
      </form>
    );
  }

  return (
    <form onSubmit={(e) => void onReset(e)} className="flex flex-col gap-6">
      <div className="grid gap-2">
        <PageTitle>Novo geslo</PageTitle>
        <p className="text-base text-ink-2">
          Če račun z naslovom <span className="font-semibold text-ink">{email}</span> obstaja, smo
          nanj poslali 6-mestno kodo.
        </p>
      </div>
      <Panel>
        {/* For password managers: the account this new password belongs to. Without it they
            treat the code field as the username and fill the email into it. */}
        <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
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
        <div className="grid gap-1.5">
          <Label htmlFor="password">Novo geslo</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={10}
            required
          />
          <p className="text-xs text-subtle">Najmanj 10 znakov.</p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="password2">Ponovite geslo</Label>
          <Input
            id="password2"
            name="password2"
            type="password"
            autoComplete="new-password"
            minLength={10}
            required
          />
        </div>
        <FormError message={error} />
        {info && <p className="text-sm text-subtle">{info}</p>}
      </Panel>
      <Button type="submit" size="lg" disabled={pending} className="h-[56px] w-full text-base">
        {pending ? 'Shranjevanje …' : 'Nastavi geslo'}
      </Button>
      <p className="text-center text-[15px] text-subtle">
        <button
          type="button"
          onClick={() => {
            setInfo(null);
            void request(email).then((ok) => {
              if (ok) setInfo('Poslali smo vam novo kodo.');
            });
          }}
          className="cursor-pointer font-semibold inline-link"
        >
          Pošlji novo kodo
        </button>
      </p>
    </form>
  );
}
