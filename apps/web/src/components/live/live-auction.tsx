'use client';

import {
  BID_KIND_LABEL,
  type BidResultDto,
  centsToInput,
  formatCents,
  type LiveAuctionStateDto,
  liveAuctionStateDtoSchema,
  parseEuroInput,
} from '@domik/shared';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Alert } from '@/components/ui/alert';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { apiJson } from '@/lib/api-client';
import { useServerClock } from './server-clock';

export type Action =
  | { kind: 'bid'; amountCents: string; key: string }
  | { kind: 'accept'; amountCents: string; key: string }
  | { kind: 'match'; amountCents: string; key: string };

const ACTION_URL: Record<Action['kind'], string> = {
  bid: 'bids',
  accept: 'accept',
  match: 'preemption-match',
};

interface LiveContext {
  state: LiveAuctionStateDto;
  /** Server time now (ms), ticking. */
  now: number;
  connection: 'connecting' | 'open' | 'lost';
  /** Confirmation of the viewer's own last bid; hidden once a newer bid exists. */
  flash: string | null;
  open: (kind: Action['kind'], amountCents: string) => void;
}

const Ctx = createContext<LiveContext | null>(null);

export function useLiveAuction(): LiveContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useLiveAuction must be used inside <LiveAuctionProvider>');
  return ctx;
}

/** What the countdown is counting to in the current phase. */
export function countdownTarget(s: LiveAuctionStateDto): string | null {
  switch (s.status) {
    case 'PUBLISHED':
    case 'REGISTRATION_CLOSED':
      return s.startsAt;
    case 'LIVE':
      return s.mode === 'ASCENDING' ? s.endsAt : s.nextStepAt;
    case 'PREEMPTION':
      return s.preemptionEndsAt;
    default:
      return null;
  }
}

/**
 * Live state of one auction for everything inside it: the SSE stream, the server clock and the
 * bid / accept / pre-emption actions with their confirmation dialog.
 */
export function LiveAuctionProvider({
  initial,
  children,
}: {
  initial: LiveAuctionStateDto;
  children: ReactNode;
}) {
  const [state, setState] = useState(initial);
  const [connection, setConnection] = useState<'connecting' | 'open' | 'lost'>('connecting');
  const { now } = useServerClock(initial.serverTime);
  const auctionId = initial.auctionId;

  // Apply a snapshot unless a newer one is already shown (stream and fetches may interleave).
  const apply = useCallback((next: LiveAuctionStateDto) => {
    setState((cur) =>
      new Date(next.serverTime).getTime() >= new Date(cur.serverTime).getTime() ? next : cur,
    );
  }, []);

  const refetch = useCallback(async () => {
    try {
      const res = await fetch(`/api/auctions/${auctionId}/live`, { cache: 'no-store' });
      const parsed = liveAuctionStateDtoSchema.safeParse(await res.json());
      if (parsed.success) apply(parsed.data);
    } catch {
      // the stream will catch up
    }
  }, [auctionId, apply]);

  useEffect(() => {
    const es = new EventSource(`/api/auctions/${auctionId}/stream`);
    es.addEventListener('state', (e) => {
      const parsed = liveAuctionStateDtoSchema.safeParse(
        JSON.parse((e as MessageEvent<string>).data),
      );
      if (parsed.success) apply(parsed.data);
    });
    es.onopen = () => {
      setConnection('open');
    };
    es.onerror = () => {
      // EventSource reconnects by itself (retry: 3000).
      setConnection('lost');
    };
    return () => {
      es.close();
    };
  }, [auctionId, apply]);

  // When a deadline passes, the worker pushes the change; fetch once more in case we missed it.
  const target = countdownTarget(state);
  const remaining = target ? new Date(target).getTime() - now : null;
  const expiredFor = useRef<string | null>(null);
  useEffect(() => {
    if (!target || remaining === null || remaining > 0 || expiredFor.current === target) return;
    expiredFor.current = target;
    const t = setTimeout(() => void refetch(), 1500);
    return () => {
      clearTimeout(t);
    };
  }, [target, remaining, refetch]);

  // --- actions -------------------------------------------------------------------------------
  const [action, setAction] = useState<Action | null>(null);
  const [pending, setPending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ text: string; seq: number } | null>(null);

  const open = useCallback((kind: Action['kind'], amountCents: string) => {
    setActionError(null);
    setFlash(null);
    // One key per confirmed intent: a retry after a network error cannot bid twice.
    setAction({ kind, amountCents, key: crypto.randomUUID() });
  }, []);

  async function submit() {
    if (!action) return;
    setPending(true);
    setActionError(null);
    const body =
      action.kind === 'bid'
        ? { amountCents: action.amountCents, idempotencyKey: action.key }
        : { expectedPriceCents: action.amountCents, idempotencyKey: action.key };
    const result = await apiJson<BidResultDto>(
      'POST',
      `/api/auctions/${auctionId}/${ACTION_URL[action.kind]}`,
      body,
    );
    setPending(false);
    if (!result.ok) {
      setActionError(result.message);
      return;
    }
    setAction(null);
    const { bid, auction } = result.data;
    setFlash({
      text:
        `Zabeleženo: ${BID_KIND_LABEL[bid.kind].toLowerCase()} ${formatCents(bid.amountCents)} (zap. št. ${String(bid.seq)}).` +
        (auction.extended ? ' Dražba je podaljšana.' : ''),
      seq: bid.seq,
    });
    void refetch();
  }

  // Price the open dialog was confirmed against no longer applies.
  const stale =
    action !== null &&
    action.kind !== 'bid' &&
    (state.currentPriceCents !== action.amountCents ||
      (action.kind === 'accept' && state.status !== 'LIVE') ||
      (action.kind === 'match' && state.status !== 'PREEMPTION'));

  const value: LiveContext = {
    state,
    now,
    connection,
    flash: flash && state.bidCount <= flash.seq ? flash.text : null,
    open,
  };

  return (
    <Ctx value={value}>
      {children}
      <ConfirmDialog
        open={action !== null}
        title={
          action?.kind === 'accept'
            ? 'Sprejem cene'
            : action?.kind === 'match'
              ? 'Uveljavitev predkupne pravice'
              : 'Oddaja ponudbe'
        }
        confirmLabel={
          action?.kind === 'accept'
            ? 'Sprejmem ceno'
            : action?.kind === 'match'
              ? 'Izenačim ponudbo'
              : 'Oddam ponudbo'
        }
        pending={pending}
        confirmDisabled={stale}
        onCancel={() => {
          setAction(null);
          setActionError(null);
        }}
        onConfirm={() => void submit()}
      >
        {action && (
          <>
            <p className="text-[32px] font-bold tracking-[-1px] num">
              {formatCents(action.amountCents)}
            </p>
            <p className="text-body">
              {action.kind === 'bid' &&
                'Ponudba je zavezujoča in nepreklicna. Če bo na koncu najvišja, ste dolžni skleniti pogodbo in plačati kupnino.'}
              {action.kind === 'accept' &&
                'S sprejemom cene oddate zavezujočo in nepreklicno ponudbo v tem znesku.'}
              {action.kind === 'match' &&
                'Z uveljavitvijo predkupne pravice zavezujoče izenačite najvišjo ponudbo.'}
            </p>
            {stale && (
              <Alert variant="warning">
                Cena ali stanje dražbe se je medtem spremenilo. Zaprite okno in poskusite znova.
              </Alert>
            )}
            {actionError && <Alert variant="destructive">{actionError}</Alert>}
          </>
        )}
      </ConfirmDialog>
    </Ctx>
  );
}

/** "Vaša ponudba" input + quick-add buttons + "Oddaj ponudbo". */
export function BidForm({
  minimumCents,
  currentCents,
  incrementCents,
  onBid,
}: {
  minimumCents: string;
  currentCents: string | null;
  incrementCents: string | null;
  onBid: (amountCents: string) => void;
}) {
  // null = follow the current minimum; a string = what the bidder typed or picked.
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const value = typed ?? centsToInput(minimumCents);
  const typedCents = parseEuroInput(value);

  function submit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (typedCents === null) {
      setError('Vnesite znesek v evrih, npr. 125.000,00.');
      return;
    }
    if (typedCents < BigInt(minimumCents)) {
      setError(`Najnižja dovoljena ponudba je ${formatCents(minimumCents)}.`);
      return;
    }
    setError(null);
    setTyped(null);
    onBid(typedCents.toString());
  }

  // Quick picks: the minimum (= current + 1 step), + 2 steps, + 5 steps.
  const picks = incrementCents
    ? [1n, 2n, 5n].map((k) => {
        const cents = BigInt(minimumCents) + (k - 1n) * BigInt(incrementCents);
        const label =
          currentCents !== null
            ? `+${formatCents(k * BigInt(incrementCents)).replace(',00 €', '')}`
            : formatCents(cents).replace(',00 €', ' €');
        return { cents, label };
      })
    : [];

  return (
    <form onSubmit={submit} noValidate className="mt-[22px]">
      <label htmlFor="bid-amount" className="block text-[13px] text-subtle">
        Vaša ponudba
      </label>
      <input
        id="bid-amount"
        inputMode="decimal"
        autoComplete="off"
        value={value}
        aria-invalid={error !== null}
        aria-describedby={error ? 'bid-error' : undefined}
        onChange={(e) => {
          setTyped(e.target.value);
          setError(null);
        }}
        className="mt-1.5 block w-full rounded-lg border border-input px-4 py-3.5 text-xl font-semibold num outline-none focus-visible:border-brand focus-visible:ring-[3px] focus-visible:ring-brand/20 aria-invalid:border-danger"
      />
      {error && (
        <p id="bid-error" className="mt-1.5 text-sm text-danger">
          {error}
        </p>
      )}
      {picks.length > 0 && (
        <div className="mt-2 grid grid-cols-3 gap-1.5">
          {picks.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setTyped(centsToInput(p.cents));
                setError(null);
              }}
              className={
                typedCents === p.cents
                  ? 'rounded-md bg-brand-tint py-2.5 text-sm font-semibold text-link num'
                  : 'rounded-md bg-page py-2.5 text-sm font-semibold text-ink num hover:bg-divider'
              }
            >
              {p.label}
            </button>
          ))}
        </div>
      )}
      <button
        type="submit"
        className="mt-3.5 block w-full rounded-lg bg-brand p-[17px] text-base font-semibold text-white hover:bg-brand-hover"
      >
        Oddaj ponudbo
      </button>
    </form>
  );
}
