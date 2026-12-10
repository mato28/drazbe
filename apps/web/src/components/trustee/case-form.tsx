'use client';

import { bankFromIban, type CaseDto } from '@domik/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ChangeEvent, type SubmitEvent, useRef, useState } from 'react';
import { Field, invalidProps } from '@/components/form/field';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiJson } from '@/lib/api-client';
import { textField } from '@/lib/form';
import { useVatAutofill } from '@/lib/use-vat-autofill';
import { cn } from '@/lib/utils';

/**
 * Grouped like the documents they come from: the company (tax number first, it fills in name and
 * address from VIES), the court case, and the estate account for deposits.
 */
type CaseField = Exclude<keyof CaseDto, 'id' | 'createdAt'>;
interface FieldDef {
  name: CaseField;
  label: string;
  placeholder: string;
  hint?: string;
  wide?: boolean;
}

const GROUPS: { title: string; fields: FieldDef[] }[] = [
  {
    title: 'Stečajni dolžnik',
    fields: [
      {
        name: 'debtorTaxId',
        label: 'Davčna številka',
        placeholder: '12345679',
      },
      {
        name: 'debtorName',
        label: 'Naziv družbe',
        placeholder: 'npr. Gradnje d.o.o. – v stečaju',
        wide: true,
      },
      {
        name: 'debtorAddress',
        label: 'Naslov sedeža',
        placeholder: 'Šmartinska cesta 152',
      },
      { name: 'debtorCity', label: 'Pošta in kraj', placeholder: '1000 Ljubljana' },
    ],
  },
  {
    title: 'Stečajni postopek',
    fields: [
      { name: 'court', label: 'Sodišče', placeholder: 'Okrožno sodišče v Ljubljani' },
      { name: 'caseNumber', label: 'Opravilna številka', placeholder: 'St 0000/2026' },
    ],
  },
  {
    title: 'Račun za varščine',
    fields: [
      {
        name: 'estateIban',
        label: 'TRR stečajnega dolžnika',
        placeholder: 'SI56 0000 0000 0000 000',
        hint: 'Na ta račun dražitelji plačujejo varščine.',
      },
      { name: 'estateBank', label: 'Banka', placeholder: 'Banka d.d.' },
    ],
  },
];

const FIELDS = GROUPS.flatMap((g) => g.fields);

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

  // Bank from the IBAN; never overwrites a bank the trustee typed in.
  const autoBank = useRef<string | null>(null);
  const [bankHint, setBankHint] = useState<string | null>(null);
  function fillBank(e: ChangeEvent<HTMLInputElement>) {
    const bank = bankFromIban(e.target.value);
    const input = formRef.current?.elements.namedItem('estateBank');
    if (!bank || !(input instanceof HTMLInputElement)) return;
    if (input.value.trim() !== '' && input.value !== autoBank.current) return;
    input.value = bank;
    autoBank.current = bank;
    setBankHint('Izpolnjeno po številki računa. Preverite pred shranjevanjem.');
  }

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
      {GROUPS.map((g, gi) => (
        <fieldset
          key={g.title}
          className={cn(
            'grid min-w-0 items-start gap-x-3.5 gap-y-4 sm:col-span-2 sm:grid-cols-2',
            gi > 0 && 'border-t border-divider pt-5',
          )}
        >
          <legend className="contents text-[15px] font-bold">
            <span className="sm:col-span-2">{g.title}</span>
          </legend>
          {g.fields.map((f) => (
            <Field
              key={f.name}
              id={f.name}
              label={f.label}
              required
              error={errors[f.name]}
              className={f.wide ? 'sm:col-span-2' : undefined}
              hint={
                f.name === 'debtorTaxId'
                  ? (vat.hint ?? 'Naziv in naslov izpolnimo samodejno iz registra VIES.')
                  : f.name === 'estateBank' && bankHint
                    ? bankHint
                    : f.hint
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
                onChange={f.name === 'estateIban' ? fillBank : undefined}
                {...invalidProps(f.name, errors[f.name])}
              />
            </Field>
          ))}
        </fieldset>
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
