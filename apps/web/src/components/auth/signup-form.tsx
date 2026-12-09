'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type SubmitEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { CheckboxRow } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageTitle, Panel } from '@/components/ui/panel';
import { Segmented } from '@/components/ui/segmented';
import { Steps } from '@/components/ui/steps';
import { authClient, authErrorMessage } from '@/lib/auth-client';
import { textField } from '@/lib/form';
import { rememberSignupBidderType, type SignupBidderType } from '@/lib/signup-intent';
import { FormError } from './form-error';

export function SignupForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [buyerType, setBuyerType] = useState<SignupBidderType>('PERSON');

  async function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = new FormData(e.currentTarget);
    const email = textField(form, 'email');
    const password = textField(form, 'password');
    if (password !== textField(form, 'passwordRepeat')) {
      setError('Gesli se ne ujemata.');
      return;
    }
    setPending(true);
    const { error } = await authClient.signUp.email({
      name: `${textField(form, 'firstName')} ${textField(form, 'lastName')}`,
      email,
      password,
      phone: textField(form, 'phone'),
    });
    setPending(false);
    if (error) {
      setError(authErrorMessage(error));
      return;
    }
    rememberSignupBidderType(buyerType);
    router.push(`/potrditev?email=${encodeURIComponent(email)}`);
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-6">
      <PageTitle>Odprite račun</PageTitle>
      <Steps steps={['Račun', 'Identiteta']} current={1} />
      <Panel>
        <div className="grid gap-1.5">
          <span className="text-[13px] font-semibold text-ink-2">Kupujem kot</span>
          <Segmented
            label="Kupujem kot"
            value={buyerType}
            onChange={setBuyerType}
            options={[
              { value: 'PERSON', label: 'Fizična oseba' },
              { value: 'COMPANY', label: 'Podjetje' },
            ]}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="firstName">Ime</Label>
            <Input id="firstName" name="firstName" autoComplete="given-name" required />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="lastName">Priimek</Label>
            <Input id="lastName" name="lastName" autoComplete="family-name" required />
          </div>
        </div>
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
          <Label htmlFor="phone">Mobilni telefon</Label>
          <Input
            id="phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            placeholder="+386 …"
            pattern="[+0-9 /().\-]{8,20}"
            required
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="password">Geslo</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="Najmanj 10 znakov"
            minLength={10}
            required
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="passwordRepeat">Ponovite geslo</Label>
          <Input
            id="passwordRepeat"
            name="passwordRepeat"
            type="password"
            autoComplete="new-password"
            minLength={10}
            required
          />
        </div>
        <CheckboxRow name="terms" required>
          Strinjam se s{' '}
          <Link href="/pogoji-uporabe" className="inline-link" target="_blank">
            splošnimi pogoji
          </Link>{' '}
          in{' '}
          <Link href="/varstvo-osebnih-podatkov" className="inline-link" target="_blank">
            politiko zasebnosti
          </Link>
          .
        </CheckboxRow>
        <FormError message={error} />
      </Panel>
      <Button type="submit" size="lg" disabled={pending} className="h-[56px] w-full text-base">
        {pending ? 'Pošiljanje …' : 'Nadaljuj'}
      </Button>
      <p className="text-center text-[15px] text-subtle">
        Že imate račun?{' '}
        <Link href="/prijava" className="font-semibold inline-link">
          Prijava
        </Link>
      </p>
    </form>
  );
}
