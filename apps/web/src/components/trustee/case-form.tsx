'use client';

import { type CaseDto } from '@domik/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type SubmitEvent, useRef, useState } from 'react';
import { Field, invalidProps } from '@/components/form/field';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiJson } from '@/lib/api-client';
import { textField } from '@/lib/form';
import { useVatAutofill } from '@/lib/use-vat-autofill';

const FIELDS = [
  {
    name: 'debtorName',
    label: 'Naziv družbe',
    placeholder: 'npr. Gradnje d.o.o. – v stečaju',
    wide: true,
  },
  { name: 'debtorTaxId', label: 'Davčna številka', placeholder: '12345679' },
  { name: 'caseNumber', label: 'Opravilna številka', placeholder: 'St 0000/2026' },
  { name: 'court', label: 'Sodišče', placeholder: 'Okrožno sodišče v Ljubljani' },
  {
    name: 'debtorAddress',
    label: 'Naslov sedeža',
    placeholder: 'Šmartinska cesta 152',
    hint: 'Izpiše se kot naslov prejemnika na plačilnem nalogu za varščino.',
  },
  { name: 'debtorCity', label: 'Pošta in kraj', placeholder: '1000 Ljubljana' },
  {
    name: 'estateIban',
    label: 'TRR stečajnega dolžnika',
    placeholder: 'SI56 0000 0000 0000 000',
    hint: 'Na ta račun dražitelji plačujejo varščine.',
    wide: true,
  },
  { name: 'estateBank', label: 'Banka', placeholder: 'Banka d.d.' },
] as const;

/** District courts that run insolvency cases (suggestions only; any text is accepted). */
const COURTS = [
  'Celju',
  'Kopru',
  'Kranju',
  'Krškem',
  'Ljubljani',
  'Mariboru',
  'Murski Soboti',
  'Novi Gorici',
  'Novem mestu',
  'Ptuju',
  'Slovenj Gradcu',
].map((c) => `Okrožno sodišče v ${c}`);

export function CaseForm({
  initial,
  disabled,
  cancelHref,
}: {
  initial?: CaseDto;
  disabled?: boolean;
  /** Where "Prekliči" leads. */
  cancelHref: string;
}) {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const vat = useVatAutofill(formRef, {
    debtorName: 'name',
    debtorAddress: 'street',
    debtorCity: 'postalCity',
  });

  async function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const body = Object.fromEntries(FIELDS.map((f) => [f.name, textField(form, f.name)]));
    setPending(true);
    setMessage(null);
    const result = initial
      ? await apiJson<CaseDto>('PUT', `/api/cases/${initial.id}`, body)
      : await apiJson<CaseDto>('POST', '/api/cases', body);
    setPending(false);

    if (!result.ok) {
      setErrors(result.fields);
      setMessage(result.message);
      return;
    }
    setErrors({});
    if (initial) {
      router.replace(cancelHref);
      router.refresh();
    } else {
      router.push(`/upravitelj/postopki/${result.data.id}`);
    }
  }

  return (
    <form
      ref={formRef}
      onSubmit={(e) => void onSubmit(e)}
      className="grid gap-x-3.5 gap-y-4 sm:grid-cols-2"
      noValidate
    >
      {FIELDS.map((f) => (
        <Field
          key={f.name}
          id={f.name}
          label={f.label}
          required
          error={errors[f.name]}
          className={'wide' in f ? 'sm:col-span-2' : undefined}
          hint={
            f.name === 'debtorTaxId'
              ? (vat.hint ?? 'Naziv in naslov izpolnimo samodejno iz registra VIES.')
              : 'hint' in f
                ? f.hint
                : undefined
          }
        >
          <Input
            id={f.name}
            name={f.name}
            defaultValue={initial?.[f.name] ?? ''}
            placeholder={f.placeholder}
            disabled={disabled}
            list={f.name === 'court' ? 'courts' : undefined}
            onBlur={f.name === 'debtorTaxId' ? vat.onBlur : undefined}
            {...invalidProps(f.name, errors[f.name])}
          />
        </Field>
      ))}
      <datalist id="courts">
        {COURTS.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      {message && (
        <Alert variant="destructive" className="sm:col-span-2">
          {message}
        </Alert>
      )}
      {!disabled && (
        <div className="mt-2 grid grid-cols-2 gap-2.5 sm:col-span-2">
          <Button asChild variant="outline" size="lg">
            <Link href={cancelHref}>Prekliči</Link>
          </Button>
          <Button type="submit" variant="ink" size="lg" disabled={pending}>
            {pending ? 'Shranjevanje …' : 'Shrani'}
          </Button>
        </div>
      )}
    </form>
  );
}
