import type {
  AuditLogRow,
  BidAttemptWithPseudonym,
  BidWithPseudonym,
  DocumentRow,
  Repositories,
  LotRow,
} from '@domik/db';
import {
  AUCTION_STATUS_LABEL,
  AUCTION_TYPE_LABEL,
  BID_KIND_LABEL,
  formatCents,
  formatDateTime,
  LOT_TYPE_LABEL,
} from '@domik/shared';
import { lotSpecs } from '../lots/specs';
import { configOf } from '../auctions/service';
import { type X509Certificate } from 'node:crypto';
import { verifyAuction, type AuctionVerification } from '../bidding/verify';
import { recordEvidence } from '../evidence/events';
import { type BidTimestampCheck } from '../timestamping/service';
import { genesisHash } from '../bidding/hash';
import { type ServiceContext } from '../context';
import { storeGeneratedDocument } from '../documents/service';
import { formatTimestamp } from '../time-format';

export { formatTimestamp };
import { auctionRulesSummary } from '../public/rules';
import { type DocumentContent, type DocumentSection } from '../registrations/statement';

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const field = (obj: unknown, key: string): unknown =>
  obj && typeof obj === 'object' && key in obj ? (obj as Record<string, unknown>)[key] : undefined;

export interface ReportParticipant {
  registrationId: string;
  pseudonym: string;
  name: string;
  taxId: string;
  address: string;
  isPreemptionHolder: boolean;
  preemptionRank: number | null;
}

export interface AuctionReportData {
  auction: Awaited<ReturnType<ServiceContext['uow']['repos']['auctions']['findById']>> & {};
  lot: Pick<
    LotRow,
    | 'type'
    | 'title'
    | 'address'
    | 'idZnak'
    | 'cadastralMunicipality'
    | 'parcelNumber'
    | 'areaM2'
    | 'municipality'
    | 'storageLocation'
  > &
    Parameters<typeof lotSpecs>[0];
  case: { court: string; caseNumber: string; debtorName: string };
  trusteeName: string;
  participants: ReportParticipant[];
  bids: BidWithPseudonym[];
  /** Refused bid submissions (accepted ones are the bids). */
  refusedAttempts: BidAttemptWithPseudonym[];
  history: AuditLogRow[];
  verification: AuctionVerification;
  generatedAt: Date;
}

function tsaCell(t: BidTimestampCheck | undefined): string {
  if (!t || t.status === 'PENDING') return 'manjka';
  if (t.status === 'INVALID' || !t.genTime) return 'NEVELJAVEN';
  return formatTimestamp(t.genTime);
}

/** One line on the chain of all bid attempts (accepted and refused) and its seals. */
function attemptsSummary(a: AuctionVerification['attempts']): string {
  if (a.count === 0) return 'Ni poskusov';
  return [
    `${String(a.count)} poskusov v verigi${a.valid ? ', brez napak' : ', NAPAKA'}`,
    a.sealedUpTo >= a.headSeq
      ? `zapečateno s časovnim žigom do št. ${String(a.sealedUpTo)}${a.lastSealAt ? ` (${formatTimestamp(a.lastSealAt)})` : ''}`
      : `zapečateno do št. ${String(a.sealedUpTo)} od ${String(a.headSeq)}`,
    `končna vrednost ${a.headHash}`,
  ].join('; ');
}

const EVENT_LABEL: Record<string, string> = {
  AUCTION_STARTED: 'začetek in pravila',
  PHASE_CLOSED: 'zaključek faze',
  TRUSTEE_ACTION: 'ukrep upravitelja',
  REPORT_SEALED: 'zapisnik',
};

/** Time-stamped auction events (start, close, trustee action), with the TSA time of each. */
function eventsSummary(events: AuctionVerification['events']): string {
  if (events.length === 0) return '—';
  return events
    .map((e) => {
      const label = EVENT_LABEL[e.kind] ?? e.kind;
      if (e.status === 'VALID' && e.genTime) return `${label}: ${formatTimestamp(e.genTime)}`;
      return `${label}: ${e.status === 'PENDING' ? 'brez žiga' : 'NEVELJAVEN ŽIG'}`;
    })
    .join('; ');
}

/** Trusted time-stamps: who issued them, coverage, and how anyone can re-check them. */
export function timestampSection(timestamps: BidTimestampCheck[]): DocumentSection {
  const valid = timestamps.filter((t) => t.status === 'VALID');
  const pending = timestamps.filter((t) => t.status === 'PENDING').length;
  const invalid = timestamps.filter((t) => t.status === 'INVALID').length;
  const tsas = [...new Set(valid.map((t) => t.tsaName).filter((n): n is string => !!n))];
  return {
    heading: 'Časovni žigi (RFC 3161)',
    paragraphs: [
      'Za vsako ponudbo je neodvisni izdajatelj časovnih žigov (TSA) podpisal njeno zgoščeno vrednost. Žig dokazuje, da je ponudba z vsemi podatki (znesek, čas strežnika, dražitelj, zaporedna številka) obstajala nespremenjena najpozneje ob času žiga. Ker zgoščena vrednost vsake ponudbe vključuje prejšnjo, žig zadnje ponudbe potrjuje tudi vse predhodne.',
      'Neodvisno preverjanje: openssl ts -verify -digest <zgoščena vrednost ponudbe> -in <žeton> -CAfile <korensko potrdilo TSA>. Žetoni so shranjeni ob ponudbah in so na voljo na zahtevo.',
    ],
    rows: [
      ['Izdajatelj žigov', tsas.join('; ') || '—'],
      [
        'Ponudbe z veljavnim žigom',
        `${String(valid.length)} od ${String(timestamps.length)}${pending ? ` (brez žiga: ${String(pending)})` : ''}${invalid ? ` (NEVELJAVNIH: ${String(invalid)})` : ''}`,
      ],
    ],
  };
}

/** Phase changes and extensions, in order, from the audit log. */
export function reportEvents(history: AuditLogRow[]): [string, string][] {
  const events: [string, string][] = [];
  for (const e of history) {
    const at = formatTimestamp(e.at);
    switch (e.action) {
      case 'auction.published':
        events.push([at, 'Dražba objavljena']);
        break;
      case 'auction.registration_closed':
        events.push([at, 'Rok za prijave potekel']);
        break;
      case 'auction.started':
        events.push([at, 'Začetek dražbe']);
        break;
      case 'auction.price_step': {
        const price = str(field(e.after, 'currentPriceCents'));
        events.push([at, `Znižanje cene na ${price ? formatCents(price) : '?'}`]);
        break;
      }
      case 'bid.bid':
      case 'bid.accept':
      case 'bid.preemption_match': {
        const before = str(field(e.before, 'endsAt'));
        const after = str(field(e.after, 'endsAt'));
        if (e.action === 'bid.accept') {
          events.push([at, `Sprejem cene (ponudba št. ${String(field(e.after, 'seq'))})`]);
        }
        if (e.action === 'bid.preemption_match') {
          events.push([
            at,
            `Uveljavitev predkupne pravice (ponudba št. ${String(field(e.after, 'seq'))})`,
          ]);
        }
        if (after && before !== after) {
          events.push([
            at,
            before
              ? `Podaljšanje dražbe do ${formatTimestamp(new Date(after))} (ponudba št. ${String(field(e.after, 'seq'))})`
              : `Nadaljevanje z zviševanjem do ${formatTimestamp(new Date(after))}`,
          ]);
        }
        break;
      }
      case 'auction.preemption_opened': {
        const until = str(field(e.after, 'preemptionEndsAt'));
        events.push([
          at,
          `Začetek faze predkupne pravice${until ? ` (do ${formatTimestamp(new Date(until))})` : ''}`,
        ]);
        break;
      }
      case 'auction.awarded':
        events.push([
          at,
          `Konec dražbe – najvišja ponudba: ${String(field(e.after, 'winnerPseudonym'))}`,
        ]);
        break;
      case 'auction.unsuccessful':
        events.push([at, `Dražba neuspešna: ${str(field(e.after, 'reason')) ?? ''}`]);
        break;
      case 'auction.stopped':
      case 'auction.cancelled':
        events.push([
          at,
          `${e.action === 'auction.stopped' ? 'Dražbo ustavil' : 'Dražbo preklical'} upravitelj: ${str(field(e.after, 'reason')) ?? ''}`,
        ]);
        break;
      default:
        break;
    }
  }
  return events;
}

// LEGAL-REVIEW: content of the zapisnik o dražbi and of its public version — see docs/legal-review.md
/**
 * The auction report (zapisnik o dražbi). `withIdentities`: the full version for the trustee /
 * court maps pseudonyms to bidders; the public version shows pseudonyms only.
 */
export function buildAuctionReport(d: AuctionReportData, withIdentities: boolean): DocumentContent {
  const a = d.auction;
  const byReg = new Map(d.participants.map((p) => [p.registrationId, p]));
  const tsaBySeq = new Map(d.verification.timestamps.map((t) => [t.seq, t]));
  const winner = a.leadingRegistrationId ? byReg.get(a.leadingRegistrationId) : undefined;
  const who = (p: ReportParticipant | undefined, pseudonym: string) =>
    withIdentities && p ? `${pseudonym} – ${p.name}` : pseudonym;
  const rules = auctionRulesSummary(configOf(a));

  const sections: DocumentSection[] = [
    {
      heading: 'Stečajni postopek',
      rows: [
        ['Sodišče', d.case.court],
        ['Opravilna številka', d.case.caseNumber],
        ['Stečajni dolžnik', d.case.debtorName],
        ['Stečajni upravitelj', d.trusteeName],
        ['Soglasje sodišča k prodaji', a.courtApprovalRef ?? '—'],
      ],
    },
    {
      heading: 'Predmet prodaje',
      rows:
        d.lot.type === 'REAL_ESTATE'
          ? [
              ['Naziv', d.lot.title],
              ['Naslov', d.lot.address ?? '—'],
              ['ID znak', d.lot.idZnak ?? '—'],
              ['Katastrska občina', d.lot.cadastralMunicipality ?? '—'],
              ['Parcela', d.lot.parcelNumber ?? '—'],
              ['Površina', d.lot.areaM2 ? `${d.lot.areaM2.replace('.', ',')} m²` : '—'],
            ]
          : [
              ['Naziv', d.lot.title],
              ['Kategorija', LOT_TYPE_LABEL[d.lot.type]],
              ['Podatki', lotSpecs(d.lot) || '—'],
              ['Kraj', d.lot.storageLocation ?? d.lot.municipality ?? '—'],
            ],
    },
    {
      heading: 'Pogoji dražbe',
      rows: [
        ['Številka dražbe', String(a.number)],
        ['Vrsta', AUCTION_TYPE_LABEL[a.type]],
        ['Izklicna cena', formatCents(a.startingPriceCents)],
        ['Varščina', formatCents(a.depositCents)],
        ['Objavljena', a.publishedAt ? formatDateTime(a.publishedAt) : '—'],
        ['Rok za prijavo', formatDateTime(a.registrationDeadline)],
        ['Začetek', formatDateTime(a.startsAt)],
      ],
      items: rules,
    },
    {
      heading: 'Udeleženci',
      ...(withIdentities
        ? {
            table: {
              compact: true,
              columns: [
                { label: 'Oznaka', width: 1.2 },
                { label: 'Dražitelj', width: 2.4 },
                { label: 'Davčna št.', width: 1 },
                { label: 'Naslov', width: 2.6 },
                { label: 'Predkupni upr.', width: 1 },
              ],
              rows: d.participants.map((p) => [
                p.pseudonym,
                p.name,
                p.taxId,
                p.address,
                p.isPreemptionHolder ? `da (${String(p.preemptionRank)})` : 'ne',
              ]),
            },
          }
        : {
            paragraphs: [
              `Na dražbi je sodelovalo ${String(d.participants.length)} potrjenih dražiteljev (${
                d.participants
                  .map(
                    (p) => p.pseudonym + (p.isPreemptionHolder ? ' – predkupni upravičenec' : ''),
                  )
                  .join(', ') || '—'
              }). Identitete dražiteljev so navedene v zapisniku, ki ga hrani stečajni upravitelj.`,
            ],
          }),
    },
    {
      heading: 'Potek dražbe (strežniški čas, Europe/Ljubljana)',
      rows: reportEvents(d.history),
    },
    {
      heading: `Ponudbe (${String(d.bids.length)})`,
      ...(d.bids.length === 0
        ? { paragraphs: ['Na dražbi ni bila oddana nobena ponudba.'] }
        : {
            table: {
              compact: true,
              columns: [
                { label: 'Št.', width: 0.5, align: 'right' as const },
                { label: 'Čas strežnika', width: 2 },
                { label: 'Časovni žig TSA', width: 2 },
                { label: 'Dražitelj', width: withIdentities ? 3 : 1.4 },
                { label: 'Vrsta', width: 1.3 },
                { label: 'Znesek', width: 1.5, align: 'right' as const },
              ],
              rows: d.bids.map((b) => [
                String(b.seq),
                formatTimestamp(b.serverTime),
                tsaCell(tsaBySeq.get(b.seq)),
                who(byReg.get(b.registrationId), b.pseudonym),
                BID_KIND_LABEL[b.kind],
                formatCents(b.amountCents),
              ]),
            },
          }),
    },
    ...(d.refusedAttempts.length === 0
      ? []
      : [
          {
            heading: `Zavrnjeni poskusi oddaje ponudb (${String(d.refusedAttempts.length)})`,
            paragraphs: [
              'Ponudbe, ki jih platforma ni sprejela (npr. prepozno, prenizko, preveč zahtev), z razlogom, kot je bil prikazan dražitelju. Naslov IP in naprava sta shranjena in na voljo na zahtevo.',
            ],
            table: {
              compact: true,
              columns: [
                { label: 'Čas prejema', width: 2 },
                { label: 'Dražitelj', width: withIdentities ? 3 : 1.4 },
                { label: 'Vrsta', width: 1.3 },
                { label: 'Znesek', width: 1.5, align: 'right' as const },
                { label: 'Razlog', width: 3 },
              ],
              rows: d.refusedAttempts.map((t) => [
                formatTimestamp(t.receivedAt),
                t.pseudonym && t.registrationId
                  ? who(byReg.get(t.registrationId), t.pseudonym)
                  : 'neprijavljen uporabnik',
                BID_KIND_LABEL[t.kind],
                t.amountCents !== null ? formatCents(t.amountCents) : '—',
                t.reason ?? t.reasonCode ?? '',
              ]),
            },
          },
        ]),
    {
      heading: 'Zgoščene vrednosti (SHA-256)',
      paragraphs: [
        'hash = sha256 kanoničnega JSON zapisa ponudbe {amountCents, auctionId, kind, prevHash, pseudonym, registrationId, rulesHash, seq, serverTime, v}: znesek v centih, id dražbe, vrsta ponudbe, prejšnja zgoščena vrednost, oznaka in prijava dražitelja, zgoščena vrednost zamrznjenih pravil, zaporedna številka in čas strežnika. Prva ponudba se veže na sha256(id dražbe). Vsaka sprememba, izbris ali vrinjenje ponudbe spremeni vse naslednje vrednosti. Natančen opis zapisa je priložen dokaznemu gradivu (README.txt).',
      ],
      table: {
        compact: true,
        columns: [
          { label: 'Št.', width: 0.5, align: 'right' },
          { label: 'Zgoščena vrednost', width: 7 },
        ],
        rows: [['0', genesisHash(a.id)], ...d.bids.map((b) => [String(b.seq), b.hash])],
      },
    },
    ...(d.bids.length === 0 ? [] : [timestampSection(d.verification.timestamps)]),
    {
      heading: 'Preverjanje celovitosti',
      rows: [
        ['Končna zgoščena vrednost', d.verification.headHash],
        [
          'Preverjanje verige',
          d.verification.valid
            ? `Brez napak (${String(d.verification.bidCount)} ponudb), preverjeno ${formatTimestamp(d.generatedAt)}`
            : `NAPAKA: ${d.verification.problems.map((p) => `št. ${String(p.seq)}: ${p.problem}`).join('; ') || 'neskladje cene'}`,
        ],
        [
          'Pravila dražbe',
          d.verification.rulesHash
            ? `Zamrznjena ob začetku, SHA-256 ${d.verification.rulesHash}${d.verification.rulesChecked ? '; vse ponudbe ustrezajo pravilom' : ''}`
            : '—',
        ],
        ['Dnevnik poskusov', attemptsSummary(d.verification.attempts)],
        ['Časovni žigi dogodkov', eventsSummary(d.verification.events)],
      ],
    },
    {
      heading: 'Izid',
      rows: [
        ['Stanje', AUCTION_STATUS_LABEL[a.status]],
        ...(a.status === 'ENDED'
          ? ([
              [
                'Najvišja ponudba',
                a.currentPriceCents !== null ? formatCents(a.currentPriceCents) : '—',
              ],
              ['Najugodnejši dražitelj', winner ? who(winner, winner.pseudonym) : '—'],
            ] as [string, string][])
          : []),
        ['Zaključek', a.closedAt ? formatTimestamp(a.closedAt) : '—'],
        ...(a.closedReason ? ([['Razlog', a.closedReason]] as [string, string][]) : []),
      ],
    },
  ];

  // Main sections are numbered (design "Zapisnik"); a sub-list such as the refused attempts is not.
  let n = 0;
  const version = withIdentities ? 'Različica za sodni spis' : 'Javna različica';
  return {
    title: `Zapisnik o spletni javni dražbi št. ${String(a.number)}`,
    subtitle: withIdentities ? version : `${version} (brez identitet dražiteljev)`,
    header: {
      reference: `Dražba ${String(a.number)} · ${d.case.caseNumber}`,
      tag: withIdentities ? 'Sodni spis' : 'Javna različica',
    },
    sections: sections.map((s) =>
      s.heading.startsWith('Zavrnjeni') ? s : { ...s, heading: `${String(++n)}. ${s.heading}` },
    ),
    footer: `Zapisnik je samodejno izdelala platforma Slobid ${formatTimestamp(d.generatedAt)} iz nespremenljivega dnevnika ponudb. Zgoščena vrednost (SHA-256) te datoteke je shranjena ob dokumentu.`,
  };
}

async function loadReportData(
  ctx: Pick<ReportContext, 'uow' | 'clock' | 'timestampTrust'>,
  auctionId: string,
): Promise<AuctionReportData | null> {
  const { repos } = ctx.uow;
  const row = await repos.auctions.findWithLotAndCase(auctionId);
  if (!row) return null;
  const { lot: lotWithCase, ...auction } = row;
  const trustee = await repos.trustees.findById(lotWithCase.case.trusteeId);
  const [registrations, bids, history, verification, attempts] = await Promise.all([
    repos.auctionRegistrations.listByAuctionWithBidder(auctionId),
    repos.bids.listByAuctionWithPseudonym(auctionId),
    repos.auditLog.listForEntity('auction', auctionId),
    verifyAuction(ctx, auctionId),
    repos.bidAttempts.listByAuction(auctionId),
  ]);
  if (!verification) return null;
  return {
    auction,
    lot: lotWithCase,
    case: lotWithCase.case,
    trusteeName: trustee?.firmName ? `${trustee.name}, ${trustee.firmName}` : (trustee?.name ?? ''),
    participants: registrations
      .filter(({ registration: r }) => r.status === 'APPROVED')
      .map(({ registration: r, bidder: b }) => ({
        registrationId: r.id,
        pseudonym: r.pseudonym,
        name:
          b.type === 'COMPANY' && b.companyName
            ? `${b.companyName} (zastopa ${b.fullName})`
            : b.fullName,
        taxId: b.taxId,
        address: b.address,
        isPreemptionHolder: r.isPreemptionHolder,
        preemptionRank: r.preemptionRank,
      })),
    bids,
    refusedAttempts: attempts.filter((t) => t.outcome === 'REFUSED'),
    history,
    verification,
    generatedAt: ctx.clock.now(),
  };
}

export interface ReportContext extends Pick<ServiceContext, 'uow' | 'clock' | 'storage' | 'pdf'> {
  /** Roots of the trusted TSAs (default: built-in development anchors). */
  timestampTrust?: readonly X509Certificate[];
  /**
   * When set, the report waits up to this long after closing for every bid to get its
   * time-stamp; after that it is sealed anyway and lists the missing ones.
   */
  timestampWaitSec?: number;
}

/**
 * Renders and stores both versions of the auction report (full + public), each with its
 * SHA-256. Idempotent: does nothing if the full report already exists. Called by the worker.
 */
// LEGAL-REVIEW: the report PDF is not sealed (no e-seal, trustee signature or time-stamp) — see docs/legal-review.md
export async function generateAuctionReports(
  ctx: ReportContext,
  auctionId: string,
): Promise<{ full: DocumentRow; public: DocumentRow } | null> {
  const existing = await ctx.uow.repos.documents.listByOwner('AUCTION', auctionId);
  if (existing.some((d) => d.kind === 'AUCTION_REPORT')) return null;
  const data = await loadReportData(ctx, auctionId);
  if (!data) return null;
  const waitUntil =
    ctx.timestampWaitSec && data.auction.closedAt
      ? data.auction.closedAt.getTime() + ctx.timestampWaitSec * 1000
      : 0;
  const { attempts } = data.verification;
  const pending =
    data.verification.timestamps.some((t) => t.status === 'PENDING') ||
    attempts.sealedUpTo < attempts.headSeq ||
    data.verification.events.some((e) => e.status === 'PENDING');
  if (pending && ctx.clock.now().getTime() < waitUntil) return null; // retried by the worker

  const number = String(data.auction.number);
  const store = async (
    withIdentities: boolean,
    afterInsert?: (repos: Repositories, doc: DocumentRow) => Promise<void>,
  ) =>
    storeGeneratedDocument(
      ctx,
      null,
      {
        ownerType: 'AUCTION',
        ownerId: auctionId,
        kind: withIdentities ? 'AUCTION_REPORT' : 'AUCTION_REPORT_PUBLIC',
        filename: `zapisnik-drazba-${number}${withIdentities ? '' : '-javni'}.pdf`,
        bytes: await ctx.pdf.render(buildAuctionReport(data, withIdentities)),
        mime: 'application/pdf',
        extension: 'pdf',
        keyPrefix: `auctions/${auctionId}`,
      },
      afterInsert,
    );
  // Public first: the full report's existence marks the job as done. Stored together with the
  // full report: the evidence record that has both PDFs (by SHA-256) time-stamped.
  const pub = await store(false);
  const full = await store(true, async (repos, doc) => {
    await recordEvidence(
      repos,
      data.auction,
      'REPORT_SEALED',
      {
        fullReport: { documentId: doc.id, sha256: doc.sha256 },
        publicReport: { documentId: pub.id, sha256: pub.sha256 },
      },
      ctx.clock.now(),
    );
  });
  return { full, public: pub };
}
