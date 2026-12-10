'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { CheckboxRow } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { apiJson } from '@/lib/api-client';

/** Queue decision: both checks before "Potrdi identiteto"; "Zavrni" asks for a reason. */
export function IdentityDecision({ profileId, nextHref }: { profileId: string; nextHref: string }) {
  const router = useRouter();
  const [matches, setMatches] = useState(false);
  const [valid, setValid] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function decide(body: unknown) {
    setPending(true);
    setError(null);
    const r = await apiJson('POST', `/api/bidders/${profileId}/identity`, body);
    setPending(false);
    if (!r.ok) {
      setError(Object.values(r.fields)[0] ?? r.message);
      return;
    }
    router.push(nextHref);
    router.refresh();
  }

  return (
    <div className="grid gap-4">
      <div className="grid gap-2.5">
        <CheckboxRow
          checked={matches}
          onChange={(e) => {
            setMatches(e.target.checked);
          }}
        >
          Podatki se ujemajo z dokumentom
        </CheckboxRow>
        <CheckboxRow
          checked={valid}
          onChange={(e) => {
            setValid(e.target.checked);
          }}
        >
          Dokument je veljaven
        </CheckboxRow>
      </div>
      {rejecting && (
        <Textarea
          rows={3}
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
          }}
          aria-label="Razlog zavrnitve (vidi ga dražitelj)"
          placeholder="Razlog zavrnitve (vidi ga dražitelj)"
        />
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {rejecting ? (
          <>
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => {
                setRejecting(false);
              }}
            >
              Nazaj
            </Button>
            <Button
              variant="destructive"
              disabled={pending || reason.trim().length < 10}
              onClick={() => void decide({ decision: 'REJECTED', reason: reason.trim() })}
            >
              Potrdi zavrnitev
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => {
                setRejecting(true);
              }}
            >
              Zavrni
            </Button>
            <Button
              disabled={pending || !matches || !valid}
              onClick={() => void decide({ decision: 'VERIFIED' })}
            >
              Potrdi identiteto
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
