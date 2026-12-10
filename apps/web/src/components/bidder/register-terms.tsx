'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { CheckboxRow } from '@/components/ui/checkbox';
import { apiJson } from '@/lib/api-client';

const row = 'border-b border-divider py-[18px] text-base last:border-b-0';

/** Step 1 of the registration: accept the terms and the ZFPPIPP statement, then register. */
export function RegisterTerms({
  auctionId,
  preemptionEnabled,
}: {
  auctionId: string;
  /** The auction allows pre-emption holders: offer "Imam predkupno pravico". */
  preemptionEnabled: boolean;
}) {
  const router = useRouter();
  const [terms, setTerms] = useState(false);
  const [notExcluded, setNotExcluded] = useState(false);
  const [preemption, setPreemption] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function register() {
    setPending(true);
    setError(null);
    const result = await apiJson('POST', `/api/auctions/${auctionId}/registrations`, {
      claimsPreemption: preemptionEnabled && preemption,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    router.refresh();
  }

  return (
    <>
      <section className="rounded-3xl border border-border bg-card px-[22px] py-2">
        <CheckboxRow
          className={row}
          checked={terms}
          onChange={(e) => {
            setTerms(e.target.checked);
          }}
        >
          Strinjam se s{' '}
          <Link href={`/drazbe/${auctionId}#pravila`} className="inline-link">
            pogoji dražbe
          </Link>
          .
        </CheckboxRow>
        <CheckboxRow
          className={row}
          checked={notExcluded}
          onChange={(e) => {
            setNotExcluded(e.target.checked);
          }}
        >
          Izjavljam, da nisem oseba, ki je po ZFPPIPP izključena iz dražbe.
        </CheckboxRow>
        {preemptionEnabled && (
          <CheckboxRow
            className={row}
            checked={preemption}
            onChange={(e) => {
              setPreemption(e.target.checked);
            }}
          >
            Imam predkupno pravico <span className="text-subtle">(neobvezno)</span>
          </CheckboxRow>
        )}
      </section>
      {error && <Alert variant="destructive">{error}</Alert>}
      <Button
        size="lg"
        className="h-14 w-full text-base"
        disabled={!terms || !notExcluded || pending}
        onClick={() => void register()}
      >
        {pending ? 'Oddajanje …' : 'Nadaljuj'}
      </Button>
    </>
  );
}
