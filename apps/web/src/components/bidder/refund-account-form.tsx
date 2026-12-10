'use client';

import { useRouter } from 'next/navigation';
import { type SubmitEvent, useState } from 'react';
import { Field } from '@/components/form/field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiJson } from '@/lib/api-client';
import { textField } from '@/lib/form';

/** Profile → Vračilo varščin: the account deposits are refunded to. */
export function RefundAccountForm({
  current,
  cancelHref,
}: {
  current: string | null;
  cancelHref: string | null;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const iban = textField(new FormData(e.currentTarget), 'iban');
    setPending(true);
    setError(null);
    const r = await apiJson('PUT', '/api/bidder/refund-iban', { iban });
    setPending(false);
    if (!r.ok) {
      setError(Object.values(r.fields).join(' ') || r.message);
      return;
    }
    router.push('/drazitelj/profil');
    router.refresh();
  }

  return (
    <form
      onSubmit={(e) => {
        void onSubmit(e);
      }}
      className="grid gap-3 pt-3 pb-2"
    >
      <Field
        id="refundIban"
        label="IBAN"
        error={error ?? undefined}
        hint="Račun na vaše ime. Nanj upravitelj vrne varščino, če na dražbi ne zmagate."
      >
        <Input
          id="refundIban"
          name="iban"
          defaultValue={current ?? ''}
          placeholder="SI56 0000 0000 0000 000"
          autoComplete="off"
          className="font-mono"
          required
        />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          Shrani
        </Button>
        {cancelHref && (
          <Button asChild variant="outline">
            <a href={cancelHref}>Prekliči</a>
          </Button>
        )}
      </div>
    </form>
  );
}
