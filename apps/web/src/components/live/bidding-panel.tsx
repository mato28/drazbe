'use client';

import {
  DEPOSIT_STATUS_LABEL,
  type DepositStatus,
  formatDateTime,
  type LiveAuctionStateDto,
  type RegistrationStatus,
} from '@domik/shared';
import { ArrowDown, Trophy } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatDayMonth, formatEuros } from '@/lib/format';
import { cn } from '@/lib/utils';
import { BidForm, countdownTarget, useLiveAuction } from './live-auction';

/** Server-side facts about the viewer and the auction that the live state does not carry. */
export interface PanelInfo {
  depositCents: string;
  registrationDeadline: string;
  /** The public phase allows new registrations. */
  registrationOpen: boolean;
  signedIn: boolean;
  registerHref: string;
  loginHref: string;
  similarHref: string;
  /** The signed-in bidder's registration for this auction. */
  registration: {
    status: RegistrationStatus;
    depositStatus: DepositStatus;
    refundedAt: string | null;
  } | null;
  /** The viewer bought the item: amounts from the sale. */
  won: {
    priceCents: string;
    depositAppliedCents: string;
    dueCents: string;
    deadline: string | null;
  } | null;
  /** DESCENDING only: every price level and when it starts. */
  ladder: { priceCents: string; startsAt: string }[];
  /** How ladder times are shown: dates (day-long steps), hh:mm, or hh:mm:ss (sub-minute steps). */
  ladderTime: 'day' | 'minute' | 'second';
}

const timeFmt = new Intl.DateTimeFormat('sl-SI', {
  timeZone: 'Europe/Ljubljana',
  hour: '2-digit',
  minute: '2-digit',
});
const secondsFmt = new Intl.DateTimeFormat('sl-SI', {
  timeZone: 'Europe/Ljubljana',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(total / 86_400);
  const h = Math.floor((total % 86_400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  const hms = `${pad(h)}:${pad(m)}:${pad(s)}`;
  return d > 0 ? `${String(d)} ${d === 1 ? 'dan' : 'dni'} ${hms}` : hms;
}

/** Before the start, the countdown replaces the start date for the last 24 hours. */
const START_COUNTDOWN_MS = 24 * 3600 * 1000;
const startLabel = (iso: string) => `${formatDayMonth(iso)}, ${timeFmt.format(new Date(iso))}`;

// --- building blocks -----------------------------------------------------------------------

type PillTone = 'brand' | 'success' | 'warning' | 'danger' | 'neutral';
const PILL: Record<PillTone, string> = {
  brand: 'bg-brand-tint text-link',
  success: 'bg-success-bg text-success',
  warning: 'bg-warning-bg text-warning',
  danger: 'bg-danger-bg text-danger',
  neutral: 'bg-divider text-ink',
};

function Pill({ tone, icon, children }: { tone: PillTone; icon?: ReactNode; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-[5px] text-[13px] font-semibold whitespace-nowrap',
        PILL[tone],
      )}
    >
      {icon ?? <span aria-hidden className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

function Stat({ label, children, hot }: { label: string; children: ReactNode; hot?: boolean }) {
  return (
    <div className="rounded-lg bg-page px-3.5 py-3">
      <div className="text-xs text-subtle">{label}</div>
      <div className={cn('mt-0.5 text-lg font-semibold num', hot && 'text-hot')}>{children}</div>
    </div>
  );
}

function Price({ children }: { children: ReactNode }) {
  return (
    <div
      className="mt-1 text-[44px] leading-[1.1] font-bold tracking-[-1.4px] num"
      aria-live="polite"
    >
      {children}
    </div>
  );
}

function Head({ label, pill }: { label?: string; pill?: ReactNode }) {
  if (!label && !pill) return null;
  if (!label) return <div className="flex">{pill}</div>;
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm text-subtle">{label}</span>
      {pill}
    </div>
  );
}

function Cta({
  href,
  onClick,
  variant = 'primary',
  children,
}: {
  href?: string;
  onClick?: () => void;
  variant?: 'primary' | 'outline';
  children: ReactNode;
}) {
  const cls = cn(
    'mt-4 block w-full rounded-lg p-[17px] text-center text-base font-semibold',
    variant === 'primary'
      ? 'bg-brand text-white hover:bg-brand-hover'
      : 'border border-border bg-card text-ink hover:bg-hover',
  );
  return href ? (
    <Link href={href} className={cls}>
      {children}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {children}
    </button>
  );
}

function Rows({ children }: { children: ReactNode }) {
  return <dl className="mt-4 text-[15px] [&>div:last-child]:border-b-0">{children}</dl>;
}

function Row({
  label,
  children,
  strong,
}: {
  label: string;
  children: ReactNode;
  strong?: boolean;
}) {
  return (
    <div className="flex justify-between gap-4 border-b border-divider py-2.5">
      <dt className="text-subtle">{label}</dt>
      <dd className={cn('text-right num', strong && 'font-bold')}>{children}</dd>
    </div>
  );
}

/** "Varščina 14.500 €" with the viewer's deposit status on the right. */
function DepositFooter({ info }: { info: PanelInfo }) {
  const r = info.registration;
  let status: ReactNode = null;
  if (r?.status === 'APPROVED' && r.depositStatus === 'PAID') {
    status = <span className="font-semibold text-success">Potrjena</span>;
  } else if (r?.depositStatus === 'REFUNDED') {
    status = (
      <span className="font-semibold text-ink">
        Vrnjena{r.refundedAt ? ` ${formatDayMonth(r.refundedAt)}` : ''}
      </span>
    );
  } else if (r) {
    status = (
      <span
        className={cn('font-semibold', r.depositStatus === 'PENDING' ? 'text-warning' : 'text-ink')}
      >
        {DEPOSIT_STATUS_LABEL[r.depositStatus]}
      </span>
    );
  }
  return (
    <div className="mt-[18px] flex justify-between gap-3 border-t border-divider pt-4 text-sm num">
      <span className="text-subtle">Varščina {formatEuros(info.depositCents)}</span>
      {status}
    </div>
  );
}

/** Register / continue registration / sign in — whichever applies before the auction. */
function RegistrationCta({ info }: { info: PanelInfo }) {
  const r = info.registration;
  if (!r) {
    if (info.registrationOpen) return <Cta href={info.registerHref}>Prijavi se na dražbo</Cta>;
    return null;
  }
  if (r.status !== 'APPROVED' && r.depositStatus === 'PENDING') {
    return (
      <Cta href={info.registerHref} variant="outline">
        Navodila za plačilo
      </Cta>
    );
  }
  return null;
}

// --- the panel -------------------------------------------------------------------------------

export function BiddingPanel({ info }: { info: PanelInfo }) {
  const { state, now, connection, flash, open } = useLiveAuction();
  const target = countdownTarget(state);
  const remaining = target ? new Date(target).getTime() - now : null;
  const viewer = state.viewer;
  const canBid = viewer?.approved === true;

  return (
    <aside className="rounded-[22px] border border-border bg-card p-6 shadow-[0_20px_40px_rgb(11_16_32/0.06)]">
      {connection === 'lost' && (
        <p className="mb-3 text-[13px] font-semibold text-danger">
          Povezava prekinjena – ponovno povezovanje …
        </p>
      )}
      <PanelBody state={state} info={info} remaining={remaining} canBid={canBid} open={open} />
      {flash && (
        <p className="mt-3 rounded-lg bg-success-bg px-3.5 py-2.5 text-sm text-success">{flash}</p>
      )}
      {!(state.status === 'ENDED' && info.won) && <DepositFooter info={info} />}
    </aside>
  );
}

function PanelBody({
  state,
  info,
  remaining,
  canBid,
  open,
}: {
  state: LiveAuctionStateDto;
  info: PanelInfo;
  remaining: number | null;
  canBid: boolean;
  open: (kind: 'bid' | 'accept' | 'match', amountCents: string) => void;
}) {
  const viewer = state.viewer;
  const price = state.currentPriceCents;

  // --- before the start ---------------------------------------------------------------------
  if (
    state.status === 'PUBLISHED' ||
    state.status === 'REGISTRATION_CLOSED' ||
    state.status === 'DRAFT'
  ) {
    // The last day before the start: a live countdown instead of the date (time in the pill).
    const soon = remaining !== null && remaining < START_COUNTDOWN_MS;
    return (
      <>
        <Head
          label="Izklicna cena"
          pill={
            <Pill tone="brand">
              Začne{' '}
              {soon
                ? `ob ${timeFmt.format(new Date(state.startsAt))}`
                : formatDayMonth(state.startsAt)}
            </Pill>
          }
        />
        <Price>{formatEuros(state.startingPriceCents)}</Price>
        <div className="mt-5 grid grid-cols-2 gap-2">
          {soon ? (
            <Stat label="Do začetka">
              <span role="timer">{formatRemaining(remaining)}</span>
            </Stat>
          ) : (
            <Stat label="Začetek">{startLabel(state.startsAt)}</Stat>
          )}
          <Stat label="Rok za varščino">{formatDayMonth(info.registrationDeadline)}</Stat>
        </div>
        <RegistrationCta info={info} />
      </>
    );
  }

  // --- live: descending ---------------------------------------------------------------------
  if (state.status === 'LIVE' && state.mode === 'DESCENDING' && price) {
    return (
      <>
        <Head
          label="Trenutna cena"
          pill={
            <Pill
              tone="warning"
              icon={<ArrowDown className="size-3.5" strokeWidth={2.5} aria-hidden />}
            >
              Dražba navzdol
            </Pill>
          }
        />
        <Price>{formatEuros(price)}</Price>
        {remaining !== null && (
          <div className="mt-[18px] flex items-center justify-between gap-3 rounded-lg bg-page px-3.5 py-3">
            <span className="text-sm text-subtle">
              {state.nextPriceCents
                ? `Znižanje na ${formatEuros(state.nextPriceCents)}`
                : 'Do konca'}
            </span>
            <span role="timer" className="text-lg font-semibold text-hot num">
              {formatRemaining(remaining)}
            </span>
          </div>
        )}
        <Ladder info={info} currentCents={price} floorCents={state.floorPriceCents} />
        {canBid ? (
          <Cta
            onClick={() => {
              open('accept', price);
            }}
          >
            Sprejmi {formatEuros(price)}
          </Cta>
        ) : (
          !info.signedIn && <Cta href={info.loginHref}>Prijava</Cta>
        )}
        <p className="mt-2.5 text-center text-[13px] text-subtle">
          {/* A DESCENDING auction has a bid increment only when it switches to ascending. */}
          {state.bidIncrementCents
            ? 'Ko nekdo sprejme ceno, se začne draženje navzgor.'
            : 'Zmaga prvi dražitelj, ki sprejme trenutno ceno.'}
        </p>
      </>
    );
  }

  // --- live: ascending (also after an accepted descending price) ------------------------------
  if (state.status === 'LIVE') {
    const outbid =
      viewer?.approved &&
      !viewer.isLeading &&
      state.bids.some((b) => b.pseudonym === viewer.pseudonym);
    return (
      <>
        <Head
          label={price ? 'Najvišja ponudba' : 'Izklicna cena'}
          pill={
            viewer?.isLeading ? (
              <Pill tone="success">Vodite</Pill>
            ) : outbid ? (
              <Pill tone="danger">Preglasovani</Pill>
            ) : undefined
          }
        />
        <Price>{formatEuros(price ?? state.startingPriceCents)}</Price>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <Stat label="Do konca" hot>
            {remaining !== null ? <span role="timer">{formatRemaining(remaining)}</span> : '—'}
          </Stat>
          <Stat label="Izklicna cena">{formatEuros(state.startingPriceCents)}</Stat>
        </div>
        {canBid && !viewer?.isLeading && state.minimumBidCents ? (
          <BidForm
            minimumCents={state.minimumBidCents}
            currentCents={price}
            incrementCents={state.bidIncrementCents}
            onBid={(cents) => {
              open('bid', cents);
            }}
          />
        ) : (
          !info.signedIn && <Cta href={info.loginHref}>Prijava</Cta>
        )}
      </>
    );
  }

  // --- pre-emption window ---------------------------------------------------------------------
  if (state.status === 'PREEMPTION' && price) {
    if (viewer?.isLeading) {
      return (
        <>
          <Head pill={<Pill tone="success">Najvišja ponudba je vaša</Pill>} />
          <Price>{formatEuros(price)}</Price>
          {state.preemptionEndsAt && (
            <p className="mt-4 rounded-xl bg-warning-bg px-3.5 py-3 text-[15px] leading-normal text-[#7A3E06]">
              Predkupni upravičenci se lahko odločijo do{' '}
              <strong>{formatDateTime(state.preemptionEndsAt)}</strong>. Če pravice ne uveljavijo,
              ste kupec.
            </p>
          )}
        </>
      );
    }
    return (
      <>
        <Head label="Najvišja ponudba" />
        <Price>{formatEuros(price)}</Price>
        {remaining !== null && (
          <div className="mt-5 grid grid-cols-1">
            <Stat label="Do konca" hot>
              <span role="timer">{formatRemaining(remaining)}</span>
            </Stat>
          </div>
        )}
        {viewer?.canMatch && (
          <>
            <Cta
              onClick={() => {
                open('match', price);
              }}
            >
              Uveljavim predkupno pravico
            </Cta>
            <p className="mt-2.5 text-center text-[13px] text-subtle">
              Najvišjo ponudbo lahko le izenačite, ne presežete.
            </p>
          </>
        )}
      </>
    );
  }

  // --- after the auction ----------------------------------------------------------------------
  if (state.status === 'ENDED' && info.won) {
    const w = info.won;
    return (
      <>
        <span className="flex size-12 items-center justify-center rounded-[14px] bg-success-bg text-success">
          <Trophy className="size-6" aria-hidden />
        </span>
        <h2 className="mt-4 text-[28px] font-bold tracking-[-0.8px]">Zmagali ste</h2>
        <Rows>
          <Row label="Vaša ponudba">{formatEuros(w.priceCents)}</Row>
          <Row label="Plačana varščina">− {formatEuros(w.depositAppliedCents)}</Row>
          <Row label="Za plačilo" strong>
            {formatEuros(w.dueCents)}
          </Row>
          {w.deadline && <Row label="Rok">{formatDateTime(w.deadline).split(',')[0]}</Row>}
        </Rows>
        <Cta href={info.registerHref}>Navodila za plačilo kupnine</Cta>
      </>
    );
  }

  if (state.status === 'ENDED') {
    const mine = viewer
      ? state.bids
          .filter((b) => b.pseudonym === viewer.pseudonym)
          .reduce<bigint | null>((m, b) => {
            const v = BigInt(b.amountCents);
            return m === null || v > m ? v : m;
          }, null)
      : null;
    return (
      <>
        <Head pill={<Pill tone="neutral">Prodano</Pill>} />
        <Price>{formatEuros(price ?? state.startingPriceCents)}</Price>
        {mine !== null && (
          <Rows>
            <Row label="Vaša najvišja ponudba">{formatEuros(mine)}</Row>
          </Rows>
        )}
        <Cta href={info.similarHref} variant="outline">
          Podobne dražbe
        </Cta>
      </>
    );
  }

  // UNSUCCESSFUL / CANCELLED
  return (
    <>
      <Head
        label="Izklicna cena"
        pill={
          <Pill tone={state.status === 'CANCELLED' ? 'danger' : 'neutral'}>
            {state.status === 'CANCELLED' ? 'Preklicana' : 'Neuspešna'}
          </Pill>
        }
      />
      <Price>{formatEuros(state.startingPriceCents)}</Price>
      {state.closedReason && <p className="mt-3 text-[15px] text-body">{state.closedReason}</p>}
      <Cta href={info.similarHref} variant="outline">
        Podobne dražbe
      </Cta>
    </>
  );
}

/** DESCENDING price ladder: two levels before and after the current one, then the floor. */
function Ladder({
  info,
  currentCents,
  floorCents,
}: {
  info: PanelInfo;
  currentCents: string;
  floorCents: string | null;
}) {
  const levels = info.ladder;
  const at = levels.findIndex((l) => l.priceCents === currentCents);
  if (at < 0) return null;
  const shown = levels.slice(Math.max(0, at - 2), at + 3);
  const lastShown = shown.at(-1);
  const floorHidden = floorCents !== null && lastShown?.priceCents !== floorCents;
  const when = (iso: string) =>
    info.ladderTime === 'day'
      ? formatDayMonth(iso)
      : (info.ladderTime === 'second' ? secondsFmt : timeFmt).format(new Date(iso));

  return (
    <ol className="mt-4 border-t border-divider pt-2">
      {shown.map((l) => {
        const cur = l.priceCents === currentCents;
        const past = BigInt(l.priceCents) > BigInt(currentCents);
        return (
          <li key={l.startsAt} className="flex items-center gap-3 py-[7px]">
            <span className="flex w-3.5 justify-center" aria-hidden>
              {cur ? (
                <span className="size-3.5 rounded-full bg-brand shadow-[0_0_0_4px_rgb(91_103_255/0.2)]" />
              ) : past ? (
                <span className="size-2.5 rounded-full bg-[#C9CED8]" />
              ) : (
                <span className="size-2.5 rounded-full border-[1.5px] border-[#C9CED8]" />
              )}
            </span>
            <span
              className={cn(
                'flex-1 text-[15px] num',
                cur ? 'font-bold text-ink' : 'font-medium',
                past ? 'text-subtle line-through' : !cur && 'text-ink',
              )}
            >
              {formatEuros(l.priceCents)}
            </span>
            <span className="text-[13px] text-subtle num">{when(l.startsAt)}</span>
          </li>
        );
      })}
      {floorHidden && floorCents && (
        <li className="flex items-center gap-3 py-[7px] text-[13px] text-subtle">
          <span className="w-3.5 text-center" aria-hidden>
            ⋮
          </span>
          Najnižja cena {formatEuros(floorCents)}
        </li>
      )}
    </ol>
  );
}

/** "Ponudbe": the bid log, newest first, pseudonyms only. */
export function BidList() {
  const { state } = useLiveAuction();
  if (state.bids.length === 0) {
    return <p className="px-5 py-3.5 text-[15px] text-subtle">Ponudb še ni.</p>;
  }
  return (
    <ol className="px-5 text-[15px]">
      {state.bids.map((b, i) => (
        <li
          key={b.seq}
          className={cn(
            'flex justify-between gap-4 border-b border-divider py-3.5 num last:border-b-0',
            i === 0 && 'font-semibold',
          )}
        >
          <span className={i === 0 ? 'text-ink' : 'text-subtle'}>{b.pseudonym}</span>
          <span>{formatEuros(b.amountCents)}</span>
        </li>
      ))}
    </ol>
  );
}
