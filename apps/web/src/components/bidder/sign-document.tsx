'use client';

import { useRouter } from 'next/navigation';
import { type ReactNode, type SubmitEvent, useEffect, useRef, useState } from 'react';
import { Field } from '@/components/form/field';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { CheckboxRow } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { apiJson } from '@/lib/api-client';
import { textField } from '@/lib/form';

/**
 * "Podpis dokumenta": the full text in a scrolling box, which has to be read to the end before
 * "Prebral sem dokument …" can be ticked; then the typed name signs it (POST …/statement/sign).
 */
export function SignDocument({
  signUrl,
  contentSha256,
  doneHref,
  children,
}: {
  signUrl: string;
  contentSha256: string;
  doneHref: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [read, setRead] = useState(false);
  const [agree, setAgree] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | undefined>();

  function checkRead() {
    const el = box.current;
    if (el && el.scrollTop + el.clientHeight >= el.scrollHeight - 8) setRead(true);
  }
  useEffect(checkRead, []);

  async function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const signerName = textField(new FormData(e.currentTarget), 'signerName');
    setPending(true);
    setError(null);
    setNameError(undefined);
    const r = await apiJson('POST', signUrl, { signerName, agree, contentSha256 });
    setPending(false);
    if (!r.ok) {
      setNameError(r.fields.signerName);
      if (!r.fields.signerName) setError(r.fields.agree ?? r.message);
      return;
    }
    router.push(doneHref);
    router.refresh();
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="grid gap-6">
      <div
        ref={box}
        onScroll={checkRead}
        tabIndex={0}
        className="max-h-[436px] overflow-y-auto rounded-2xl border border-border bg-card px-8 py-9 outline-none focus-visible:ring-[3px] focus-visible:ring-brand/25 max-sm:px-5 max-sm:py-6"
      >
        {children}
      </div>
      <div className="grid gap-5 rounded-2xl border border-border bg-card p-[22px]">
        <Field id="signerName" label="Ime in priimek" error={nameError}>
          <Input id="signerName" name="signerName" autoComplete="name" required />
        </Field>
        <CheckboxRow
          checked={agree}
          disabled={!read}
          onChange={(e) => {
            setAgree(e.currentTarget.checked);
          }}
        >
          Prebral sem dokument in se z njim strinjam.
        </CheckboxRow>
      </div>
      {error && <Alert variant="destructive">{error}</Alert>}
      <Button type="submit" size="lg" disabled={!agree || pending}>
        {pending ? 'Podpisovanje …' : 'Podpiši dokument'}
      </Button>
    </form>
  );
}
