'use client';

import Link from 'next/link';
import { type SubmitEvent, useState } from 'react';
import { Field, invalidProps } from '@/components/form/field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageTitle, Panel } from '@/components/ui/panel';
import { Textarea } from '@/components/ui/textarea';
import { apiJson } from '@/lib/api-client';
import { textField } from '@/lib/form';
import { FormError } from './form-error';

const FIELDS = ['name', 'email', 'phone', 'licenseNumber', 'firmName', 'message', 'website'];

/** Public form: a trustee asks for an account; the operator checks the licence and opens it. */
export function TrusteeAccessForm() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = new FormData(e.currentTarget);
    const body = Object.fromEntries(FIELDS.map((f) => [f, textField(form, f)]));
    setPending(true);
    const result = await apiJson('POST', '/api/public/trustee-access-requests', body);
    setPending(false);
    if (!result.ok) {
      setErrors(result.fields);
      setError(result.message);
      return;
    }
    setSentTo(body.email ?? '');
  }

  if (sentTo !== null) {
    return (
      <div className="flex flex-col gap-6">
        <PageTitle>Prošnjo smo prejeli</PageTitle>
        <p className="text-base text-ink-2">
          Ko preverimo vašo licenco, odpremo račun upravitelja in na naslov{' '}
          <span className="font-semibold text-ink">{sentTo}</span> pošljemo povezavo za nastavitev
          gesla. Običajno v enem delovnem dnevu.
        </p>
        <Button asChild size="lg" variant="outline" className="h-[56px] w-full text-base">
          <Link href="/">Na začetno stran</Link>
        </Button>
      </div>
    );
  }

  const text = (
    name: string,
    label: string,
    extra: { type?: string; autoComplete?: string; required?: boolean; hint?: string } = {},
  ) => (
    <Field id={name} label={label} required={extra.required} error={errors[name]} hint={extra.hint}>
      <Input
        id={name}
        name={name}
        type={extra.type ?? 'text'}
        autoComplete={extra.autoComplete}
        required={extra.required}
        {...invalidProps(name, errors[name])}
      />
    </Field>
  );

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-6" noValidate>
      <div className="grid gap-2">
        <PageTitle>Dostop za upravitelje</PageTitle>
        <p className="text-base text-ink-2">
          Račune stečajnih upraviteljev odpiramo sami, ko preverimo licenco. Pustite podatke in
          javili se vam bomo.
        </p>
      </div>
      <Panel>
        {text('name', 'Ime in priimek', { autoComplete: 'name', required: true })}
        {text('email', 'E-pošta', { type: 'email', autoComplete: 'email', required: true })}
        {text('phone', 'Telefon', { type: 'tel', autoComplete: 'tel', required: true })}
        {text('licenseNumber', 'Številka licence')}
        {text('firmName', 'Družba', { autoComplete: 'organization' })}
        <Field id="message" label="Sporočilo" error={errors.message}>
          <Textarea
            id="message"
            name="message"
            rows={4}
            {...invalidProps('message', errors.message)}
          />
        </Field>
        {/* Honeypot for bots: off-screen, not focusable, ignored by autofill. */}
        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="absolute -left-[9999px] h-px w-px opacity-0"
        />
        <FormError message={error} />
      </Panel>
      <Button type="submit" size="lg" disabled={pending} className="h-[56px] w-full text-base">
        {pending ? 'Pošiljanje …' : 'Pošlji prošnjo'}
      </Button>
      <p className="text-center text-[15px] text-subtle">
        Že imate račun?{' '}
        <Link href="/prijava?naprej=%2Fupravitelj" className="font-semibold inline-link">
          Prijava
        </Link>
      </p>
    </form>
  );
}
