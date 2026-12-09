'use client';

import {
  type AuctionDto,
  type AuctionInputWire,
  type AuctionType,
  fromDateTimeLocal,
  parseEuroInput,
} from '@domik/shared';
import { useRouter } from 'next/navigation';
import { type SubmitEvent, useState } from 'react';
import { Field, invalidProps } from '@/components/form/field';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input, InputWithSuffix } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { SwitchRow } from '@/components/ui/switch';
import { apiJson } from '@/lib/api-client';
import { textField } from '@/lib/form';

/** Form state as text, exactly as shown in the inputs. */
export interface AuctionFormValues {
  type: AuctionType;
  startingPrice: string;
  bidIncrement: string;
  priceDecrement: string;
  floorPrice: string;
  stepDurationSec: string;
  switchToAscendingOnAccept: boolean;
  startsAt: string;
  endsAt: string;
  extensionWindowSec: string;
  extensionSec: string;
  registrationDeadline: string;
  deposit: string;
  preemptionEnabled: boolean;
  preemptionWindowSec: string;
  courtApprovalRef: string;
}

const MONEY_HINT = 'Vnesite znesek, npr. 185.000,00.';

export function AuctionForm({
  lotId,
  auctionId,
  initial,
}: {
  lotId: string;
  /** Set when editing an existing draft. */
  auctionId?: string;
  initial: AuctionFormValues;
}) {
  const router = useRouter();
  const [type, setType] = useState<AuctionType>(initial.type);
  const [switchToAscending, setSwitchToAscending] = useState(initial.switchToAscendingOnAccept);
  const [preemption, setPreemption] = useState(initial.preemptionEnabled);
  const [extension, setExtension] = useState(initial.extensionWindowSec.trim() !== '0');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const ascendingPhase = type === 'ASCENDING' || switchToAscending;

  async function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const clientErrors: Record<string, string> = {};

    /** Euro text -> cents string; '' -> null; invalid -> field error. */
    const money = (input: string, field: string, required = false): string | null => {
      const text = textField(form, input).trim();
      if (text === '') {
        if (required) clientErrors[field] = 'Polje je obvezno.';
        return null;
      }
      const cents = parseEuroInput(text);
      if (cents === null) {
        clientErrors[field] = MONEY_HINT;
        return null;
      }
      return cents.toString();
    };
    const instant = (input: string, field: string, required = false): string | null => {
      const text = textField(form, input);
      if (text === '') {
        if (required) clientErrors[field] = 'Polje je obvezno.';
        return null;
      }
      const date = fromDateTimeLocal(text);
      if (!date) {
        clientErrors[field] = 'Neveljaven datum in ura.';
        return null;
      }
      return date.toISOString();
    };
    const int = (input: string, field: string): number | null => {
      const text = textField(form, input).trim();
      if (text === '') return null;
      if (!/^\d{1,6}$/.test(text)) {
        clientErrors[field] = 'Vnesite celo število.';
        return null;
      }
      return Number(text);
    };

    const startingPriceCents = money('startingPrice', 'startingPriceCents', true);
    const startsAt = instant('startsAt', 'startsAt', true);
    const body: Partial<AuctionInputWire> = {
      type,
      bidIncrementCents: ascendingPhase ? money('bidIncrement', 'bidIncrementCents') : null,
      priceDecrementCents:
        type === 'DESCENDING' ? money('priceDecrement', 'priceDecrementCents') : null,
      floorPriceCents: type === 'DESCENDING' ? money('floorPrice', 'floorPriceCents') : null,
      stepDurationSec: type === 'DESCENDING' ? int('stepDurationSec', 'stepDurationSec') : null,
      switchToAscendingOnAccept: type === 'DESCENDING' && switchToAscending,
      endsAt: type === 'ASCENDING' ? instant('endsAt', 'endsAt') : null,
      registrationDeadline: instant('registrationDeadline', 'registrationDeadline'),
      depositCents: money('deposit', 'depositCents'),
      preemptionEnabled: preemption,
      courtApprovalRef: textField(form, 'courtApprovalRef'),
    };
    if (ascendingPhase && !extension) {
      // "Podaljšanje ob pozni ponudbi" off is the existing 0-second window (no extension).
      body.extensionWindowSec = 0;
    } else if (ascendingPhase) {
      const window = int('extensionWindowSec', 'extensionWindowSec');
      const ext = int('extensionSec', 'extensionSec');
      if (window !== null) body.extensionWindowSec = window;
      if (ext !== null) body.extensionSec = ext;
    }
    if (preemption) {
      const window = int('preemptionWindowSec', 'preemptionWindowSec');
      if (window !== null) body.preemptionWindowSec = window;
    }

    if (Object.keys(clientErrors).length > 0 || !startingPriceCents || !startsAt) {
      setErrors(clientErrors);
      setMessage('Podatki niso veljavni. Preverite označena polja.');
      return;
    }

    setPending(true);
    setMessage(null);
    const payload = { ...body, startingPriceCents, startsAt };
    const result = auctionId
      ? await apiJson<AuctionDto>('PUT', `/api/auctions/${auctionId}`, payload)
      : await apiJson<AuctionDto>('POST', `/api/lots/${lotId}/auctions`, payload);
    setPending(false);

    if (!result.ok) {
      setErrors(result.fields);
      setMessage(result.message);
      return;
    }
    router.push(`/upravitelj/drazbe/${result.data.id}`);
    router.refresh();
  }

  const field = (
    name: keyof AuctionFormValues,
    errorKey: string,
    label: string,
    extra: {
      hint?: string;
      placeholder?: string;
      required?: boolean;
      type?: string;
      inputMode?: 'decimal' | 'numeric';
      suffix?: string;
      fallback?: string;
      wide?: boolean;
    } = {},
  ) => {
    const props = {
      id: name,
      name,
      type: extra.type ?? 'text',
      inputMode: extra.inputMode,
      defaultValue:
        String(initial[name]).trim() === '0' && extra.fallback
          ? extra.fallback
          : String(initial[name]),
      placeholder: extra.placeholder,
      ...invalidProps(name, errors[errorKey]),
    };
    return (
      <Field
        id={name}
        label={label}
        error={errors[errorKey]}
        hint={extra.hint}
        required={extra.required ?? false}
        className={extra.wide ? 'sm:col-span-2' : undefined}
      >
        {extra.suffix ? <InputWithSuffix suffix={extra.suffix} {...props} /> : <Input {...props} />}
      </Field>
    );
  };
  const eur = (
    name: keyof AuctionFormValues,
    errorKey: string,
    label: string,
    hint?: string,
    required = false,
  ) =>
    field(name, errorKey, label, {
      ...(hint ? { hint } : {}),
      placeholder: '0,00',
      inputMode: 'decimal',
      suffix: '€',
      required,
    });
  const secs = (
    name: keyof AuctionFormValues,
    errorKey: string,
    label: string,
    hint?: string,
    fallback?: string,
  ) =>
    field(name, errorKey, label, {
      ...(hint ? { hint } : {}),
      ...(fallback ? { fallback } : {}),
      inputMode: 'numeric',
      suffix: 's',
    });
  const dateTime = (
    name: keyof AuctionFormValues,
    errorKey: string,
    label: string,
    hint?: string,
    required = false,
  ) =>
    field(name, errorKey, label, { ...(hint ? { hint } : {}), type: 'datetime-local', required });

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="grid gap-4" noValidate>
      <div className="grid gap-1.5">
        <span className="text-[13px] font-semibold text-ink-2">Vrsta dražbe</span>
        <Segmented
          label="Vrsta dražbe"
          value={type}
          onChange={setType}
          options={[
            { value: 'ASCENDING', label: 'Navzgor' },
            { value: 'DESCENDING', label: 'Navzdol' },
          ]}
        />
      </div>

      <div className="grid gap-x-3.5 gap-y-4 sm:grid-cols-2">
        {type === 'ASCENDING' ? (
          <>
            {eur('startingPrice', 'startingPriceCents', 'Izklicna cena', undefined, true)}
            {eur(
              'bidIncrement',
              'bidIncrementCents',
              'Najnižji korak',
              'Najmanjši znesek, za katerega mora biti ponudba višja.',
              true,
            )}
          </>
        ) : (
          <>
            {eur('startingPrice', 'startingPriceCents', 'Začetna cena', undefined, true)}
            {eur(
              'floorPrice',
              'floorPriceCents',
              'Najnižja cena',
              'Pod to ceno se cena ne zniža.',
              true,
            )}
            {eur('priceDecrement', 'priceDecrementCents', 'Znižanje za', undefined, true)}
            {secs(
              'stepDurationSec',
              'stepDurationSec',
              'Na vsakih',
              'Čas, po katerem se cena zniža za en korak.',
            )}
            {switchToAscending &&
              eur(
                'bidIncrement',
                'bidIncrementCents',
                'Najnižji korak',
                'Najmanjši znesek, za katerega mora biti ponudba višja.',
                true,
              )}
          </>
        )}
        {eur('deposit', 'depositCents', 'Varščina', 'Prazno = 10 % izklicne cene.')}
        {dateTime(
          'registrationDeadline',
          'registrationDeadline',
          'Rok za prijavo in plačilo varščine',
          'Prazno = 2 delovna dneva pred začetkom dražbe.',
        )}
        {dateTime('startsAt', 'startsAt', 'Začetek', 'Čas v Sloveniji.', true)}
        {type === 'ASCENDING' && dateTime('endsAt', 'endsAt', 'Konec', undefined, true)}
      </div>

      <div className="grid gap-4 border-t border-divider pt-4">
        {type === 'DESCENDING' && (
          <SwitchRow
            label="Po prvi ponudbi draženje navzgor"
            description="Ko nekdo sprejme ceno, lahko ostali še dvigujejo"
            checked={switchToAscending}
            onChange={(e) => {
              setSwitchToAscending(e.target.checked);
            }}
          />
        )}
        {ascendingPhase && (
          <>
            <SwitchRow
              label="Podaljšanje ob pozni ponudbi"
              description="Ponudba tik pred koncem podaljša dražbo"
              checked={extension}
              onChange={(e) => {
                setExtension(e.target.checked);
              }}
            />
            {extension && (
              <div className="grid gap-x-3.5 gap-y-4 sm:grid-cols-2">
                {secs(
                  'extensionWindowSec',
                  'extensionWindowSec',
                  'Okno podaljšanja',
                  'Ponudba v tem času pred koncem podaljša dražbo.',
                  '120',
                )}
                {secs(
                  'extensionSec',
                  'extensionSec',
                  'Podaljšanje',
                  'Za toliko se dražba podaljša od trenutka ponudbe.',
                )}
              </div>
            )}
          </>
        )}
        <SwitchRow
          label="Predkupna pravica"
          description="Po koncu dražbe lahko predkupni upravičenec izenači najvišjo ponudbo"
          checked={preemption}
          onChange={(e) => {
            setPreemption(e.target.checked);
          }}
        />
        {preemption && (
          <div className="grid gap-x-3.5 gap-y-4 sm:grid-cols-2">
            {secs(
              'preemptionWindowSec',
              'preemptionWindowSec',
              'Rok za uveljavitev predkupne pravice',
            )}
          </div>
        )}
      </div>

      <div className="grid gap-x-3.5 gap-y-4 border-t border-divider pt-4 sm:grid-cols-2">
        {field('courtApprovalRef', 'courtApprovalRef', 'Sklep o soglasju sodišča k prodaji', {
          hint: 'Opravilna številka in datum sklepa. Obvezno pred objavo dražbe.',
          placeholder: 'St 1234/2026, sklep z dne 1. 2. 2027',
          wide: true,
        })}
      </div>

      {message && <Alert variant="destructive">{message}</Alert>}
      <div className="mt-2 grid grid-cols-2 gap-2.5 sm:flex sm:justify-end">
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => {
            router.back();
          }}
        >
          Prekliči
        </Button>
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? 'Shranjevanje …' : 'Shrani osnutek'}
        </Button>
      </div>
    </form>
  );
}
