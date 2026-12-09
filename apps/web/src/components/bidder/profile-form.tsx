'use client';

import { type BidderProfileDto, type BidderType } from '@domik/shared';
import { useRouter } from 'next/navigation';
import { type SubmitEvent, useRef, useState } from 'react';
import { Field, invalidProps } from '@/components/form/field';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { CheckboxRow } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Segmented } from '@/components/ui/segmented';
import { apiJson } from '@/lib/api-client';
import { textField } from '@/lib/form';
import { useVatAutofill } from '@/lib/use-vat-autofill';

export function ProfileForm({
  initial,
  defaultName,
  defaultPhone,
  defaultType,
  locked,
}: {
  initial: BidderProfileDto | null;
  defaultName: string;
  defaultPhone: string;
  /** Bidder type chosen at sign-up ("Kupujem kot"), used until a profile exists. */
  defaultType?: BidderType | null;
  locked: boolean;
}) {
  const router = useRouter();
  const [type, setType] = useState<BidderType>(initial?.type ?? defaultType ?? 'PERSON');
  const [isRepresentative, setIsRepresentative] = useState(
    initial?.actsAsLegalRepresentative ?? true,
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const vat = useVatAutofill(formRef, { companyName: 'name', address: 'address' });

  async function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const company = type === 'COMPANY';
    setPending(true);
    setMessage(null);
    const result = await apiJson<BidderProfileDto>('PUT', '/api/bidder/profile', {
      type,
      fullName: textField(form, 'fullName'),
      taxId: textField(form, 'taxId'),
      address: textField(form, 'address'),
      phone: textField(form, 'phone'),
      companyName: company ? textField(form, 'companyName') : null,
      companyRegNo: company ? textField(form, 'companyRegNo') : null,
      representativeName: company ? textField(form, 'representativeName') : null,
      actsAsLegalRepresentative: company ? isRepresentative : true,
    });
    setPending(false);
    if (!result.ok) {
      setErrors(result.fields);
      setMessage({ text: result.message });
      return;
    }
    setErrors({});
    // Back to the read-only view of the profile.
    router.replace('/drazitelj/profil');
    router.refresh();
  }

  const input = (
    name: string,
    label: string,
    value: string,
    extra: {
      placeholder?: string;
      hint?: string | null;
      type?: string;
      className?: string;
      onBlur?: (e: { currentTarget: HTMLInputElement }) => void;
    } = {},
  ) => (
    <Field
      id={name}
      label={label}
      required
      error={errors[name]}
      hint={extra.hint ?? undefined}
      className={extra.className}
    >
      <Input
        id={name}
        name={name}
        type={extra.type ?? 'text'}
        defaultValue={value}
        placeholder={extra.placeholder}
        disabled={locked}
        onBlur={extra.onBlur}
        {...invalidProps(name, errors[name])}
      />
    </Field>
  );

  return (
    <form
      ref={formRef}
      onSubmit={(e) => void onSubmit(e)}
      className="grid gap-4 sm:grid-cols-2"
      noValidate
    >
      <div className="grid gap-2 sm:col-span-2">
        <Label>Kupujem kot</Label>
        <Segmented
          label="Kupujem kot"
          value={type}
          onChange={(t) => {
            if (!locked) setType(t);
          }}
          options={[
            { value: 'PERSON', label: 'Fizična oseba' },
            { value: 'COMPANY', label: 'Podjetje' },
          ]}
        />
      </div>

      {type === 'COMPANY' && (
        <>
          {input('companyName', 'Naziv pravne osebe', initial?.companyName ?? '', {
            placeholder: 'Podjetje d.o.o.',
            className: 'sm:col-span-2',
          })}
          {input('companyRegNo', 'Matična številka', initial?.companyRegNo ?? '', {
            placeholder: '1234567000',
          })}
          {input('representativeName', 'Zakoniti zastopnik', initial?.representativeName ?? '')}
        </>
      )}

      {input(
        'fullName',
        type === 'COMPANY' ? 'Ime in priimek osebe, ki bo dražila' : 'Ime in priimek',
        initial?.fullName ?? defaultName,
      )}
      {input(
        'taxId',
        type === 'COMPANY' ? 'Davčna številka pravne osebe' : 'Davčna številka',
        initial?.taxId ?? '',
        type === 'COMPANY'
          ? {
              placeholder: '12345679',
              hint: vat.hint ?? 'Naziv in sedež izpolnimo samodejno iz registra VIES.',
              onBlur: vat.onBlur,
            }
          : { placeholder: '12345679' },
      )}
      {input(
        'address',
        type === 'COMPANY' ? 'Sedež' : 'Naslov stalnega prebivališča',
        initial?.address ?? '',
        {
          placeholder: 'Slovenska cesta 1, 1000 Ljubljana',
          className: 'sm:col-span-2',
        },
      )}
      {input('phone', 'Telefonska številka', initial?.phone ?? defaultPhone, {
        type: 'tel',
        placeholder: '041 123 456',
      })}

      {type === 'COMPANY' && (
        <CheckboxRow
          id="actsAsLegalRepresentative"
          className="self-end pb-2"
          checked={isRepresentative}
          disabled={locked}
          onChange={(e) => {
            setIsRepresentative(e.target.checked);
          }}
        >
          Oseba, ki bo dražila, je zakoniti zastopnik
          <span className="block text-[13px] text-subtle">
            Če ni, spodaj naložite pooblastilo zakonitega zastopnika.
          </span>
        </CheckboxRow>
      )}

      {message && (
        <Alert variant="destructive" className="sm:col-span-2">
          {message.text}
        </Alert>
      )}
      {!locked && (
        <div className="sm:col-span-2">
          <Button type="submit" size="lg" disabled={pending}>
            {pending ? 'Shranjevanje …' : 'Shrani podatke'}
          </Button>
        </div>
      )}
    </form>
  );
}
