import { bidderService, type MyAuction, type MyAuctionTab, registrationService } from '@domik/core';
import { DEPOSIT_STATUS_LABEL, PUBLIC_PHASE_LABEL, REGISTRATION_STATUS_LABEL } from '@domik/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AccountFrame } from '@/components/bidder/account-frame';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDayMonth, formatEuros, formatTimeLeft } from '@/lib/format';
import { publicDocumentUrl } from '@/lib/site';
import { cn } from '@/lib/utils';
import { serviceContext } from '@/server/services';
import { bidderActor } from '@/server/trustee-page';

export const metadata: Metadata = { title: 'Moje dražbe' };

type Tone = 'success' | 'destructive' | 'warning' | 'default' | 'neutral';

interface RowView {
  pill: string;
  tone: Tone;
  when: string | null;
  href: string;
  figures: { label: string; value: string }[];
  action?: { label: string; href: string; ink?: boolean };
}

/** How one auction is shown in the list (design MojeDrazbe / MojeDrazbeZakljucene). */
function rowView(a: MyAuction, now: Date): RowView {
  const page = `/drazbe/${a.auctionId}`;
  const registration = `/drazitelj/drazbe/${a.auctionId}`;
  const starts = `začne ${formatDayMonth(a.startsAt)}`;
  const left = a.endsAt ? formatTimeLeft(a.endsAt, now) : null;
  const closed = a.closedAt ?? a.endsAt;
  const ended = closed ? `zaključeno ${formatDayMonth(closed)}` : null;
  const deposit = { label: 'Varščina', value: formatEuros(a.depositCents) };
  const myBid = a.myBidCents !== null && {
    label: 'Vaša ponudba',
    value: formatEuros(a.myBidCents),
  };
  const highest = a.highestBidCents !== null && {
    label: 'Najvišja',
    value: formatEuros(a.highestBidCents),
  };
  const refund =
    a.depositStatus === 'PENDING'
      ? []
      : [
          deposit,
          a.refundedAt
            ? { label: 'Vrnjena', value: formatDayMonth(a.refundedAt) }
            : { label: 'Stanje', value: DEPOSIT_STATUS_LABEL[a.depositStatus] },
        ];
  const similar = { label: 'Podobne dražbe', href: '/drazbe' };
  const only = <T,>(xs: (T | false)[]) => xs.filter((x): x is T => x !== false);

  switch (a.state) {
    case 'DEPOSIT_PENDING':
      return {
        pill: 'Čaka plačilo varščine',
        tone: 'warning',
        when: starts,
        href: registration,
        figures: [deposit, { label: 'Rok', value: formatDayMonth(a.registrationDeadline) }],
        action: { label: 'Navodila za plačilo', href: registration },
      };
    case 'IN_REVIEW':
    case 'APPROVED':
      return {
        pill: REGISTRATION_STATUS_LABEL[a.state === 'IN_REVIEW' ? 'PENDING' : 'APPROVED'],
        tone: a.state === 'IN_REVIEW' ? 'warning' : 'default',
        when: starts,
        href: registration,
        figures: [deposit],
      };
    case 'REJECTED':
      return {
        pill: REGISTRATION_STATUS_LABEL.REJECTED,
        tone: 'destructive',
        when: ended ?? starts,
        href: registration,
        figures: refund,
      };
    case 'LEADING':
      return {
        pill: 'Vodite',
        tone: 'success',
        when: left,
        href: page,
        figures: only([myBid, highest]),
      };
    case 'OUTBID':
      return {
        pill: 'Preglasovani',
        tone: 'destructive',
        when: left,
        href: page,
        figures: only([myBid, highest]),
        action: { label: 'Ponudi znova', href: page, ink: true },
      };
    case 'LIVE':
      return { pill: 'V teku', tone: 'default', when: left, href: page, figures: only([highest]) };
    case 'CAN_MATCH':
      return {
        pill: 'V teku',
        tone: 'default',
        when: a.preemptionEndsAt ? formatTimeLeft(a.preemptionEndsAt, now) : null,
        href: page,
        figures: only([highest]),
        action: { label: 'Uveljavim predkupno pravico', href: page, ink: true },
      };
    case 'AWAITING_PREEMPTION':
      return {
        pill: 'Čaka predkupne upravičence',
        tone: 'warning',
        when: ended,
        href: page,
        figures: only([
          myBid,
          a.preemptionEndsAt !== null && {
            label: 'Odločitev do',
            value: formatDayMonth(a.preemptionEndsAt),
          },
        ]),
      };
    case 'WON':
      return {
        pill: 'Zmagali',
        tone: 'default',
        when: ended,
        href: page,
        figures: a.sale
          ? only([
              { label: 'Za plačilo', value: formatEuros(a.sale.dueCents) },
              a.sale.deadline !== null && { label: 'Rok', value: formatDayMonth(a.sale.deadline) },
            ])
          : only([myBid]),
        ...(a.sale && { action: { label: 'Navodila za plačilo', href: page, ink: true } }),
      };
    case 'LOST':
      return {
        pill: 'Niste zmagali',
        tone: 'neutral',
        when: ended,
        href: page,
        figures: refund,
        action: similar,
      };
    case 'UNSUCCESSFUL':
    case 'CANCELLED':
      return {
        pill: PUBLIC_PHASE_LABEL[a.state],
        tone: 'neutral',
        when: ended,
        href: page,
        figures: refund,
        action: similar,
      };
  }
}

function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <Badge
      variant={tone === 'neutral' ? 'secondary' : tone}
      className={cn(tone === 'neutral' && 'bg-hover')}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {children}
    </Badge>
  );
}

function Row({ a, now }: { a: MyAuction; now: Date }) {
  const v = rowView(a, now);
  return (
    <li className="flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-card p-3">
      <div className="h-[84px] w-28 shrink-0 overflow-hidden rounded-lg bg-placeholder">
        {a.coverPhotoId && (
          // eslint-disable-next-line @next/next/no-img-element -- served via a signed-URL redirect
          <img
            src={publicDocumentUrl(a.coverPhotoId)}
            alt=""
            loading="lazy"
            className="size-full object-cover"
          />
        )}
      </div>
      <div className="min-w-0 flex-[1_1_200px]">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={v.tone}>{v.pill}</Pill>
          {v.when && <span className="text-[13px] text-subtle">{v.when}</span>}
        </div>
        <Link href={v.href} className="mt-2 block text-[17px] font-semibold hover:text-link">
          {a.lotTitle}
        </Link>
        {a.municipality && <div className="mt-0.5 text-sm text-subtle">{a.municipality}</div>}
      </div>
      <div className="flex flex-wrap items-center gap-6 pr-2">
        {v.figures.map((f) => (
          <div key={f.label} className="text-right">
            <div className="text-xs text-subtle">{f.label}</div>
            <div className="text-[17px] font-bold">{f.value}</div>
          </div>
        ))}
        {v.action && (
          <Button asChild size="sm" variant={v.action.ink ? 'ink' : 'outline'}>
            <Link href={v.action.href}>{v.action.label}</Link>
          </Button>
        )}
      </div>
    </li>
  );
}

const TABS: { tab: MyAuctionTab; label: string; href: string }[] = [
  { tab: 'active', label: 'Aktivne', href: '/drazitelj' },
  { tab: 'closed', label: 'Zaključene', href: '/drazitelj?tab=zakljucene' },
];

export default async function MyAuctionsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const actor = await bidderActor();
  const ctx = serviceContext();
  const [{ tab: tabParam }, onboarding, auctions] = await Promise.all([
    searchParams,
    bidderService.getOnboarding(ctx, actor),
    registrationService.listMyAuctions(ctx, actor),
  ]);
  const tab: MyAuctionTab = tabParam === 'zakljucene' ? 'closed' : 'active';
  const { profile, missing } = onboarding;
  const now = new Date();
  const shown = auctions.filter((a) => a.tab === tab);

  return (
    <AccountFrame>
      {missing.length > 0 && (
        <Alert variant="warning" className="grid gap-2">
          <p className="font-medium">Pred prijavo na dražbo dokončajte svoj profil:</p>
          <ul className="list-disc pl-5">
            {missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
          <Button asChild size="sm" className="w-fit">
            <Link href="/drazitelj/profil">Uredi podatke</Link>
          </Button>
        </Alert>
      )}
      {profile?.status === 'REJECTED' && (
        <Alert variant="destructive">
          {profile.rejectionReason} –{' '}
          <Link href="/drazitelj/profil" className="underline underline-offset-2">
            popravite podatke
          </Link>
        </Alert>
      )}

      <nav aria-label="Moje dražbe" className="flex gap-1 self-start rounded-lg bg-divider p-1">
        {TABS.map((t) => {
          const active = t.tab === tab;
          return (
            <Link
              key={t.tab}
              href={t.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'rounded-[9px] px-3.5 py-2 text-sm',
                active ? 'bg-card font-semibold shadow-segment' : 'font-medium text-ink-2',
              )}
            >
              {t.label}{' '}
              <span className="text-subtle">{auctions.filter((a) => a.tab === t.tab).length}</span>
            </Link>
          );
        })}
      </nav>

      {auctions.length === 0 ? (
        <p className="text-sm text-subtle">
          Niste še prijavljeni na nobeno dražbo. Izberite dražbo in na njeni strani kliknite
          »Prijavi se na dražbo«.
        </p>
      ) : (
        <ul className="flex flex-col gap-4">
          {shown.map((a) => (
            <Row key={a.auctionId} a={a} now={now} />
          ))}
        </ul>
      )}
    </AccountFrame>
  );
}
