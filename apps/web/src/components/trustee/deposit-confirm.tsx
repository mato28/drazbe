'use client';

import { centsToInput, parseEuroInput } from '@domik/shared';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Field, invalidProps } from '@/components/form/field';
import { Button } from '@/components/ui/button';
import { CheckboxRow } from '@/components/ui/checkbox';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input, InputWithSuffix } from '@/components/ui/input';
import { apiJson } from '@/lib/api-client';
import { formatEuros } from '@/lib/format';

/** Today in Slovenia as YYYY-MM-DD (default "Datum prejema"). */
const today = (): string =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Ljubljana' }).format(new Date());

/**
 * "Potrdi plačilo" + the "Potrdi plačilo varščine" dialog: the trustee enters what arrived on
 * the estate account and when, and confirms it came from an account in the bidder's name.
 */
export function DepositConfirmButton({
  registrationId,
  bidderName,
  paymentReference,
  depositCents,
  size = 'sm',
}: {
  registrationId: string;
  bidderName: string;
  paymentReference: string;
  /** Expected amount (cents, as a string: server → client). */
  depositCents: string;
  size?: 'sm' | 'default';
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [receivedOn, setReceivedOn] = useState('');
  const [own, setOwn] = useState(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);

  const start = () => {
    setAmount(centsToInput(BigInt(depositCents)));
    setReceivedOn(today());
    setOwn(false);
    setErrors({});
    setMessage(null);
    setOpen(true);
  };

  const confirm = async () => {
    const cents = parseEuroInput(amount);
    if (cents === null) {
      setErrors({ receivedAmountCents: 'Vnesite prejeti znesek.' });
      return;
    }
    setPending(true);
    setErrors({});
    setMessage(null);
    const r = await apiJson('POST', `/api/registrations/${registrationId}/deposit`, {
      status: 'PAID',
      receivedAmountCents: cents.toString(),
      receivedOn,
      fromBidderAccount: own,
    });
    setPending(false);
    if (!r.ok) {
      setErrors(r.fields);
      if (Object.keys(r.fields).length === 0) setMessage(r.message);
      return;
    }
    setOpen(false);
    router.refresh();
  };

  const facts: [string, string][] = [
    ['Dražitelj', bidderName],
    ['Referenca', paymentReference],
    ['Pričakovan znesek', formatEuros(BigInt(depositCents))],
  ];

  return (
    <>
      <Button size={size} onClick={start}>
        Potrdi plačilo
      </Button>
      <ConfirmDialog
        open={open}
        title="Potrdi plačilo varščine"
        confirmLabel="Potrdi"
        pending={pending}
        confirmDisabled={!own}
        onConfirm={() => void confirm()}
        onCancel={() => {
          setOpen(false);
        }}
      >
        <dl className="grid rounded-xl bg-hover px-4 text-[15px]">
          {facts.map(([k, v], i) => (
            <div
              key={k}
              className={`flex justify-between gap-4 py-2.5 ${i > 0 ? 'border-t border-divider' : ''}`}
            >
              <dt className="text-subtle">{k}</dt>
              <dd className={k === 'Referenca' ? 'font-mono text-sm' : 'font-semibold'}>{v}</dd>
            </div>
          ))}
        </dl>
        <Field id="receivedAmount" label="Prejeti znesek" error={errors.receivedAmountCents}>
          <InputWithSuffix
            id="receivedAmount"
            suffix="€"
            inputMode="decimal"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
            }}
            {...invalidProps('receivedAmount', errors.receivedAmountCents)}
          />
        </Field>
        <Field id="receivedOn" label="Datum prejema" error={errors.receivedOn}>
          <Input
            id="receivedOn"
            type="date"
            max={today()}
            value={receivedOn}
            onChange={(e) => {
              setReceivedOn(e.target.value);
            }}
            {...invalidProps('receivedOn', errors.receivedOn)}
          />
        </Field>
        <CheckboxRow
          checked={own}
          onChange={(e) => {
            setOwn(e.target.checked);
          }}
        >
          Plačilo je prispelo z računa na ime dražitelja.
        </CheckboxRow>
        {(message ?? errors.fromBidderAccount) && (
          <p role="alert" className="text-sm text-danger">
            {message ?? errors.fromBidderAccount}
          </p>
        )}
      </ConfirmDialog>
    </>
  );
}
