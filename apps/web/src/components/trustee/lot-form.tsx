'use client';

import {
  centsToInput,
  LOT_TYPE_LABEL,
  LOT_TYPES,
  type LotDto,
  type LotType,
  parseEuroInput,
  PROPERTY_KIND_LABEL,
  PROPERTY_KINDS,
} from '@domik/shared';
import { useRouter } from 'next/navigation';
import { type SubmitEvent, useState } from 'react';
import { Field, invalidProps } from '@/components/form/field';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { CheckboxRow } from '@/components/ui/checkbox';
import { Input, InputWithSuffix } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { apiJson } from '@/lib/api-client';
import { NEW_AUCTION_FLAG } from '@/components/trustee/new-auction-steps';
import { textField } from '@/lib/form';
import { cn } from '@/lib/utils';

const TEXT_FIELDS = [
  {
    name: 'cadastralMunicipality',
    label: 'Katastrska občina',
    placeholder: 'npr. 1737 Bežigrad',
  },
  { name: 'parcelNumber', label: 'Parcelna številka', placeholder: '1234/5' },
  { name: 'buildingId', label: 'Številka stavbe', placeholder: '678' },
  { name: 'partId', label: 'Številka dela stavbe', placeholder: '12' },
  { name: 'idZnak', label: 'ID znak', placeholder: '1736-678-12' },
] as const;
const LAND_USE = {
  name: 'landUse',
  label: 'Namenska raba',
  placeholder: 'Območje stanovanj (SS)',
} as const;

type MovableField =
  | 'manufacturer'
  | 'model'
  | 'manufactureYear'
  | 'mileageKm'
  | 'vin'
  | 'firstRegistration'
  | 'serialNumber'
  | 'quantity'
  | 'unit'
  | 'storageLocation';

interface MovableInput {
  name: MovableField;
  label: string;
  placeholder?: string;
  suffix?: string;
  numeric?: boolean;
  type?: 'date';
  span: 2 | 3 | 6;
}

const YEAR = {
  name: 'manufactureYear',
  label: 'Letnik',
  placeholder: '2019',
  numeric: true,
  span: 2,
} as const;
const QUANTITY = {
  name: 'quantity',
  label: 'Količina',
  placeholder: '12',
  numeric: true,
  span: 2,
} as const;
const UNIT = { name: 'unit', label: 'Enota', placeholder: 'kos', span: 2 } as const;

/** Fields of each movable category, in form order. */
const MOVABLE_INPUTS: Record<Exclude<LotType, 'REAL_ESTATE'>, readonly MovableInput[]> = {
  VEHICLE: [
    { name: 'manufacturer', label: 'Znamka', placeholder: 'npr. Škoda', span: 3 },
    { name: 'model', label: 'Model', placeholder: 'Octavia 2.0 TDI', span: 3 },
    YEAR,
    {
      name: 'mileageKm',
      label: 'Prevoženi kilometri',
      placeholder: '84.500',
      suffix: 'km',
      numeric: true,
      span: 2,
    },
    { name: 'firstRegistration', label: 'Prva registracija', type: 'date', span: 2 },
    { name: 'vin', label: 'Številka šasije (VIN)', placeholder: 'TMBJJ7NE5L0123456', span: 6 },
  ],
  EQUIPMENT: [
    { name: 'manufacturer', label: 'Proizvajalec', placeholder: 'npr. DMG Mori', span: 3 },
    { name: 'model', label: 'Model / tip', placeholder: 'CTX 310', span: 3 },
    YEAR,
    { name: 'serialNumber', label: 'Serijska številka', placeholder: 'SN 12345', span: 2 },
    { ...QUANTITY, placeholder: '1' },
    UNIT,
  ],
  INVENTORY: [
    QUANTITY,
    { ...UNIT, placeholder: 'paleta' },
    {
      name: 'storageLocation',
      label: 'Lokacija skladišča',
      placeholder: 'Skladišče, Celovška 100, Ljubljana',
      span: 6,
    },
  ],
  OTHER: [],
};

const TITLE_PLACEHOLDER: Record<LotType, string> = {
  REAL_ESTATE: 'Dvosobno stanovanje, Ljubljana – Bežigrad',
  VEHICLE: 'Škoda Octavia 2.0 TDI, 2019',
  EQUIPMENT: 'CNC stružnica DMG Mori CTX 310',
  INVENTORY: 'Zaloga keramičnih ploščic, 120 palet',
  OTHER: 'Blagovna znamka in domena',
};

const movableValue = (initial: LotDto | undefined, name: MovableField): string => {
  const v = initial?.[name];
  if (v === null || v === undefined) return '';
  if (name === 'mileageKm') return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (name === 'quantity')
    return String(v)
      .replace(/\.?0+$/, '')
      .replace('.', ',');
  return String(v);
};

/** Category chips (design: PortalNova "Kategorija"). */
function CategoryChips({
  value,
  onChange,
  disabled,
}: {
  value: LotType;
  onChange: (t: LotType) => void;
  disabled?: boolean | undefined;
}) {
  return (
    <div className="sm:col-span-6">
      <div id="lot-type-label" className="text-[13px] font-semibold text-ink-2">
        Kategorija
      </div>
      <div role="radiogroup" aria-labelledby="lot-type-label" className="mt-2 flex flex-wrap gap-2">
        {LOT_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={value === t}
            disabled={disabled}
            onClick={() => {
              onChange(t);
            }}
            className={cn(
              'rounded-full px-4 py-2.5 text-sm font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-brand/25 disabled:opacity-60',
              value === t ? 'bg-ink text-white' : 'border border-border bg-card text-ink',
            )}
          >
            {LOT_TYPE_LABEL[t]}
          </button>
        ))}
      </div>
    </div>
  );
}

export function LotForm({
  caseId,
  initial,
  disabled,
}: {
  caseId: string;
  initial?: LotDto;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [type, setType] = useState<LotType>(initial?.type ?? 'REAL_ESTATE');
  const isRealEstate = type === 'REAL_ESTATE';

  async function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const clientErrors: Record<string, string> = {};

    const appraisalText = textField(form, 'appraisalValue').trim();
    const appraisal = appraisalText === '' ? null : parseEuroInput(appraisalText);
    if (appraisalText !== '' && appraisal === null) {
      clientErrors.appraisalValueCents = 'Vnesite znesek, npr. 185.000,00.';
    }
    const areaText = textField(form, 'areaM2').trim().replace(',', '.');
    if (areaText !== '' && !/^\d{1,10}(\.\d{1,2})?$/.test(areaText)) {
      clientErrors.areaM2 = 'Vnesite površino, npr. 58,40.';
    }
    const quantityText = textField(form, 'quantity').trim().replace(/\./g, '').replace(',', '.');
    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors);
      setMessage({ kind: 'error', text: 'Podatki niso veljavni. Preverite označena polja.' });
      return;
    }

    const body = {
      type,
      title: textField(form, 'title'),
      propertyKind: textField(form, 'propertyKind'),
      municipality: textField(form, 'municipality'),
      description: textField(form, 'description'),
      address: textField(form, 'address'),
      encumbrancesText: textField(form, 'encumbrancesText'),
      ...Object.fromEntries(
        [...TEXT_FIELDS, LAND_USE].map((f) => [f.name, textField(form, f.name)]),
      ),
      areaM2: areaText === '' ? null : areaText,
      appraisalValueCents: appraisal === null ? null : appraisal.toString(),
      isAgricultural: form.get('isAgricultural') === 'on',
      ...Object.fromEntries(
        (isRealEstate ? [] : MOVABLE_INPUTS[type]).map((f) => [f.name, textField(form, f.name)]),
      ),
      quantity: quantityText === '' ? null : quantityText,
    };

    setPending(true);
    setMessage(null);
    const result = initial
      ? await apiJson<LotDto>('PUT', `/api/lots/${initial.id}`, body)
      : await apiJson<LotDto>('POST', `/api/cases/${caseId}/lots`, body);
    setPending(false);

    if (!result.ok) {
      setErrors(result.fields);
      setMessage({ kind: 'error', text: result.message });
      return;
    }
    setErrors({});
    if (initial) {
      setMessage({ kind: 'success', text: 'Spremembe so shranjene.' });
      router.refresh();
    } else {
      router.push(`/upravitelj/predmeti/${result.data.id}?${NEW_AUCTION_FLAG}`);
    }
  }

  const span = { 6: 'sm:col-span-6', 3: 'sm:col-span-3', 2: 'sm:col-span-2' } as const;
  return (
    <form
      onSubmit={(e) => void onSubmit(e)}
      className="grid gap-x-3.5 gap-y-4 sm:grid-cols-6"
      noValidate
    >
      <CategoryChips value={type} onChange={setType} disabled={disabled} />
      <Field id="title" label="Naziv" required error={errors.title} className={span[6]}>
        <Input
          id="title"
          name="title"
          defaultValue={initial?.title ?? ''}
          placeholder={TITLE_PLACEHOLDER[type]}
          disabled={disabled}
          {...invalidProps('title', errors.title)}
        />
      </Field>
      <Field
        id="municipality"
        label="Kraj"
        required
        error={errors.municipality}
        className={span[3]}
        hint="Javno prikazan kraj, npr. Ljubljana."
      >
        <Input
          id="municipality"
          name="municipality"
          defaultValue={initial?.municipality ?? ''}
          placeholder="Ljubljana – Bežigrad"
          disabled={disabled}
          {...invalidProps('municipality', errors.municipality)}
        />
      </Field>
      {isRealEstate ? (
        <>
          <Field
            id="propertyKind"
            label="Vrsta nepremičnine"
            required
            error={errors.propertyKind}
            className={span[3]}
          >
            <NativeSelect
              id="propertyKind"
              name="propertyKind"
              defaultValue={initial?.propertyKind ?? ''}
              disabled={disabled}
              {...invalidProps('propertyKind', errors.propertyKind)}
            >
              <option value="" disabled>
                Izberite …
              </option>
              {PROPERTY_KINDS.map((k) => (
                <option key={k} value={k}>
                  {PROPERTY_KIND_LABEL[k]}
                </option>
              ))}
            </NativeSelect>
          </Field>

          {TEXT_FIELDS.map((f) => (
            <Field
              key={f.name}
              id={f.name}
              label={f.label}
              error={errors[f.name]}
              className={span[2]}
            >
              <Input
                id={f.name}
                name={f.name}
                defaultValue={initial?.[f.name] ?? ''}
                placeholder={f.placeholder}
                disabled={disabled}
                {...invalidProps(f.name, errors[f.name])}
              />
            </Field>
          ))}

          <Field id="areaM2" label="Površina" error={errors.areaM2} className={span[2]}>
            <InputWithSuffix
              suffix="m²"
              id="areaM2"
              name="areaM2"
              inputMode="decimal"
              defaultValue={initial?.areaM2?.replace('.', ',') ?? ''}
              placeholder="58,40"
              disabled={disabled}
              {...invalidProps('areaM2', errors.areaM2)}
            />
          </Field>
          <Field
            id={LAND_USE.name}
            label={LAND_USE.label}
            error={errors.landUse}
            className={span[3]}
          >
            <Input
              id={LAND_USE.name}
              name={LAND_USE.name}
              defaultValue={initial?.landUse ?? ''}
              placeholder={LAND_USE.placeholder}
              disabled={disabled}
              {...invalidProps(LAND_USE.name, errors.landUse)}
            />
          </Field>
        </>
      ) : (
        MOVABLE_INPUTS[type].map((f) => (
          <Field
            key={`${type}-${f.name}`}
            id={f.name}
            label={f.label}
            error={errors[f.name]}
            className={span[f.span]}
          >
            {f.suffix ? (
              <InputWithSuffix
                suffix={f.suffix}
                id={f.name}
                name={f.name}
                inputMode="numeric"
                defaultValue={movableValue(initial, f.name)}
                placeholder={f.placeholder}
                disabled={disabled}
                {...invalidProps(f.name, errors[f.name])}
              />
            ) : (
              <Input
                id={f.name}
                name={f.name}
                type={f.type ?? 'text'}
                inputMode={f.numeric ? 'decimal' : undefined}
                defaultValue={movableValue(initial, f.name)}
                placeholder={f.placeholder}
                disabled={disabled}
                {...invalidProps(f.name, errors[f.name])}
              />
            )}
          </Field>
        ))
      )}
      <Field
        id="appraisalValue"
        label="Ocenjena vrednost"
        error={errors.appraisalValueCents}
        className={span[3]}
        hint="Po cenitvenem poročilu."
      >
        <InputWithSuffix
          suffix="€"
          id="appraisalValue"
          name="appraisalValue"
          inputMode="decimal"
          defaultValue={
            initial?.appraisalValueCents ? centsToInput(initial.appraisalValueCents) : ''
          }
          placeholder="185.000,00"
          disabled={disabled}
          {...invalidProps('appraisalValue', errors.appraisalValueCents)}
        />
      </Field>

      {isRealEstate && (
        <Field id="address" label="Naslov" error={errors.address} className={span[6]}>
          <Input
            id="address"
            name="address"
            defaultValue={initial?.address ?? ''}
            placeholder="Primerna ulica 10, 1000 Ljubljana"
            disabled={disabled}
          />
        </Field>
      )}
      <Field id="description" label="Opis" error={errors.description} className={span[6]}>
        <Textarea
          id="description"
          name="description"
          rows={4}
          defaultValue={initial?.description ?? ''}
          placeholder={isRealEstate ? 'Stanje, lega, ogled …' : 'Stanje, oprema, ogled …'}
          disabled={disabled}
        />
      </Field>
      {isRealEstate && (
        <>
          <Field
            id="encumbrancesText"
            label="Bremena in omejitve"
            error={errors.encumbrancesText}
            className={span[6]}
            hint="Hipoteke, služnosti, najemna razmerja, zaznambe …"
          >
            <Textarea
              id="encumbrancesText"
              name="encumbrancesText"
              rows={3}
              defaultValue={initial?.encumbrancesText ?? ''}
              disabled={disabled}
            />
          </Field>

          <CheckboxRow
            id="isAgricultural"
            name="isAgricultural"
            defaultChecked={initial?.isAgricultural ?? false}
            disabled={disabled}
            className={span[6]}
          >
            Kmetijsko zemljišče, gozd ali kmetija
            <span className="mt-0.5 block text-[13px] text-subtle">
              Prodaja kmetijskih zemljišč poteka po posebnem postopku (ZKZ) in je ta različica
              platforme ne podpira – dražbe za tak predmet ne bo mogoče objaviti.
            </span>
          </CheckboxRow>
        </>
      )}

      {message && (
        <Alert variant={message.kind === 'error' ? 'destructive' : 'success'} className={span[6]}>
          {message.text}
        </Alert>
      )}
      {!disabled && (
        <div className={span[6]}>
          <Button type="submit" disabled={pending}>
            {pending ? 'Shranjevanje …' : initial ? 'Shrani' : 'Naprej: fotografije in dokumenti'}
          </Button>
        </div>
      )}
    </form>
  );
}
