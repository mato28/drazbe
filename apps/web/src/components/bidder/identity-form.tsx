'use client';

import { type BidderType } from '@domik/shared';
import { Check, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type SubmitEvent, useState } from 'react';
import { FormError } from '@/components/auth/form-error';
import { Field } from '@/components/form/field';
import { Button } from '@/components/ui/button';
import { CheckboxRow } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Panel } from '@/components/ui/panel';
import { apiUpload } from '@/lib/api-client';
import { textField } from '@/lib/form';
import { cn } from '@/lib/utils';

const ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';

function IdSide({
  name,
  label,
  error,
}: {
  name: 'idFront' | 'idBack';
  label: string;
  error: string | undefined;
}) {
  const [file, setFile] = useState<string | null>(null);
  return (
    <div className="grid gap-1">
      <label
        className={cn(
          'flex aspect-[16/10] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[14px] border-[1.5px] border-dashed bg-[#FAFBFC] px-3 text-center text-sm font-semibold text-ink-2 focus-within:ring-[3px] focus-within:ring-brand/25',
          file ? 'border-success bg-success-bg' : 'border-[#C9CED8]',
          error && 'border-danger',
        )}
      >
        {file ? (
          <Check className="size-[22px] text-success" aria-hidden />
        ) : (
          <Upload className="size-[22px]" strokeWidth={1.8} aria-hidden />
        )}
        {label}
        {file && (
          <span className="max-w-full truncate text-xs font-normal text-subtle">{file}</span>
        )}
        <input
          type="file"
          name={name}
          accept={ACCEPT}
          capture="environment"
          className="sr-only"
          onChange={(e) => {
            setFile(e.target.files?.[0]?.name ?? null);
          }}
        />
      </label>
      {error && <p className="text-[13px] text-danger">{error}</p>}
    </div>
  );
}

/**
 * Sign-up step 2 ("Potrdite identiteto"): both sides of the ID, address, tax number and the
 * refund account, sent for review together.
 */
export function IdentityForm({
  type,
  fullName,
  phone,
  needsId,
}: {
  type: BidderType;
  fullName: string;
  phone: string;
  /** No ID document uploaded yet: both sides are required. */
  needsId: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const company = type === 'COMPANY';

  async function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const body = new FormData();
    body.set(
      'data',
      JSON.stringify({
        type,
        fullName,
        phone,
        taxId: textField(form, 'taxId'),
        address: textField(form, 'address'),
        companyName: company ? textField(form, 'companyName') : null,
        companyRegNo: company ? textField(form, 'companyRegNo') : null,
        representativeName: company ? fullName : null,
        actsAsLegalRepresentative: company ? form.get('isRepresentative') === 'on' : true,
        refundIban: textField(form, 'refundIban'),
      }),
    );
    const missingSides: Record<string, string> = {};
    for (const [side, message] of [
      ['idFront', 'Naložite sprednjo stran osebnega dokumenta.'],
      ['idBack', 'Naložite zadnjo stran osebnega dokumenta.'],
    ] as const) {
      const f = form.get(side);
      if (f instanceof File && f.size > 0) body.set(side, f);
      else if (needsId) missingSides[side] = message;
    }
    setPending(true);
    setFields({});
    setError(null);
    const r = await apiUpload('/api/bidder/identity', body);
    setPending(false);
    if (!r.ok) {
      setFields({ ...missingSides, ...r.fields });
      if (Object.keys(r.fields).length === 0) setError(r.message);
      return;
    }
    router.push('/drazitelj/profil');
    router.refresh();
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-6" noValidate>
      <Panel>
        <div className="text-[15px] font-bold">Osebni dokument</div>
        <div className="grid grid-cols-2 gap-2.5">
          <IdSide name="idFront" label="Spredaj" error={fields.idFront} />
          <IdSide name="idBack" label="Zadaj" error={fields.idBack} />
        </div>
        {!needsId && (
          <p className="text-[13px] text-subtle">
            Osebni dokument je že naložen. Novo fotografijo naložite le, če jo želite zamenjati.
          </p>
        )}
      </Panel>
      <Panel>
        <div className="text-[15px] font-bold">Podatki</div>
        {company && (
          <>
            <Field id="companyName" label="Naziv podjetja" error={fields.companyName}>
              <Input id="companyName" name="companyName" autoComplete="organization" />
            </Field>
            <Field id="companyRegNo" label="Matična številka" error={fields.companyRegNo}>
              <Input id="companyRegNo" name="companyRegNo" inputMode="numeric" />
            </Field>
          </>
        )}
        <Field id="address" label={company ? 'Sedež' : 'Naslov'} error={fields.address}>
          <Input
            id="address"
            name="address"
            autoComplete="street-address"
            placeholder="Ulica in hišna številka, pošta"
          />
        </Field>
        <Field id="taxId" label="Davčna številka" error={fields.taxId}>
          <Input id="taxId" name="taxId" inputMode="numeric" placeholder="00000000" />
        </Field>
        <Field
          id="refundIban"
          label="IBAN za vračilo varščin"
          error={fields.refundIban}
          hint="Račun mora biti na vaše ime."
        >
          <Input id="refundIban" name="refundIban" placeholder="SI56 …" className="font-mono" />
        </Field>
        {company && (
          <CheckboxRow name="isRepresentative" defaultChecked>
            Sem zakoniti zastopnik podjetja
          </CheckboxRow>
        )}
        <FormError message={error} />
      </Panel>
      <Button type="submit" size="lg" disabled={pending} className="h-[56px] w-full text-base">
        {pending ? 'Pošiljanje …' : 'Pošlji v preverjanje'}
      </Button>
    </form>
  );
}
