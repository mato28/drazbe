import { type X509Certificate } from 'node:crypto';
import { attemptHashPreimage } from '../bidding/attempt-chain';
import { bidHashPreimage } from '../bidding/hash';
import { type ServiceContext } from '../context';
import { VERIFY_SCRIPT } from '../evidence/verify-script';

export interface EvidenceFile {
  name: string;
  bytes: Uint8Array;
}

const text = (s: string) => new TextEncoder().encode(s);
const pad = (n: number) => String(n).padStart(4, '0');

/**
 * Evidence package of an auction for an independent expert (format: docs/evidence-format.md):
 * the frozen rules, per bid and per attempt the exact hashed text, the RFC 3161 tokens, the TSA
 * roots, a stand-alone Python checker and instructions. Everything can be checked with stock
 * OpenSSL and Python, without trusting this platform's code.
 */
export async function exportBidEvidence(
  ctx: Pick<ServiceContext, 'uow'>,
  auctionId: string,
  trustAnchors: readonly X509Certificate[],
): Promise<EvidenceFile[] | null> {
  const { repos } = ctx.uow;
  const auction = await repos.auctions.findById(auctionId);
  if (!auction) return null;
  const [bids, attempts, seals, events] = await Promise.all([
    repos.bids.listByAuctionWithPseudonym(auctionId),
    repos.bidAttempts.listByAuction(auctionId),
    repos.bidAttempts.listSeals(auctionId),
    repos.evidenceStamps.listByAuction(auctionId),
  ]);
  const files: EvidenceFile[] = [{ name: 'auction-id.txt', bytes: text(`${auctionId}\n`) }];
  if (auction.rulesSnapshot) files.push({ name: 'rules.json', bytes: text(auction.rulesSnapshot) });

  const bidIndex: string[] = [];
  for (const b of bids) {
    const base = `bids/bid-${pad(b.seq)}`;
    files.push({ name: `${base}.txt`, bytes: text(bidHashPreimage(b, auction.rulesHash)) });
    if (b.tsaToken) files.push({ name: `${base}.tst`, bytes: Buffer.from(b.tsaToken, 'base64') });
    bidIndex.push(
      `${base}\tv${String(b.hashVersion)}\t${b.kind}\t${b.hash}\t${b.serverTime.toISOString()}\t${b.tsaToken ? 'TSA' : '-'}`,
    );
  }
  const attemptIndex: string[] = [];
  for (const a of attempts) {
    const base = `attempts/attempt-${pad(a.seq)}`;
    files.push({ name: `${base}.json`, bytes: text(attemptHashPreimage(a, a.seq, a.prevHash)) });
    attemptIndex.push(`${base}\t${a.outcome}\t${a.hash}\t${a.receivedAt.toISOString()}`);
  }
  for (const s of seals) {
    files.push({
      name: `attempts/seal-${pad(s.upToSeq)}.tst`,
      bytes: Buffer.from(s.tsaToken, 'base64'),
    });
  }
  const eventIndex: string[] = [];
  for (const e of events) {
    const base = `events/event-${pad(e.seq)}`;
    files.push({ name: `${base}.json`, bytes: text(e.subject) });
    if (e.tsaToken) files.push({ name: `${base}.tst`, bytes: Buffer.from(e.tsaToken, 'base64') });
    eventIndex.push(
      `${base}\t${e.kind}\t${e.subjectHash}\t${e.createdAt.toISOString()}\t${e.tsaToken ? 'TSA' : '-'}`,
    );
  }
  files.push(
    { name: 'tsa-roots.pem', bytes: text(trustAnchors.map((c) => c.toString()).join('')) },
    {
      name: 'bids.tsv',
      bytes: text(`file\tformat\tkind\tsha256\tserverTime\ttimestamp\n${bidIndex.join('\n')}\n`),
    },
    {
      name: 'attempts.tsv',
      bytes: text(`file\toutcome\tsha256\treceivedAt\n${attemptIndex.join('\n')}\n`),
    },
    {
      name: 'events.tsv',
      bytes: text(`file\tkind\tsha256\tat\ttimestamp\n${eventIndex.join('\n')}\n`),
    },
    { name: 'preveri.py', bytes: text(VERIFY_SCRIPT) },
    {
      name: 'README.txt',
      bytes: text(
        [
          `Dokazno gradivo dražbe ${auctionId}`,
          'Natančen opis zapisov: docs/evidence-format.md (Slobid).',
          '',
          'rules.json            pravila dražbe, zamrznjena ob začetku (kanonični JSON)',
          'bids/bid-NNNN.txt     natančno besedilo, iz katerega je izračunana zgoščena vrednost ponudbe',
          '                      (kanonični JSON z vrsto ponudbe, dražiteljem in sha256 pravil)',
          'bids/bid-NNNN.tst     časovni žig RFC 3161 nad sha256(bid-NNNN.txt)',
          'attempts/attempt-NNNN.json  vsak poskus oddaje ponudbe (sprejet ali zavrnjen), kanonični JSON',
          'attempts/seal-NNNN.tst      časovni žig nad sha256(attempt-NNNN.json): zajame vse poskuse do NNNN',
          'events/event-NNNN.json  dogodek dražbe s časovnim žigom (začetek s pravili, zaključek faze,',
          '                      ukrep upravitelja, zapečaten zapisnik) in takratni konec obeh verig',
          'events/event-NNNN.tst   časovni žig nad sha256(event-NNNN.json)',
          'tsa-roots.pem         korenska potrdila izdajatelja časovnih žigov',
          'preveri.py            preveri obe verigi, dogodke in vsako ponudbo glede na pravila (Python 3.9+)',
          '',
          'Preverjanje:',
          '  python3 preveri.py .',
          '  openssl ts -verify -data bids/bid-0001.txt -in bids/bid-0001.tst -token_in -CAfile tsa-roots.pem',
          '  openssl ts -verify -data attempts/attempt-0042.json -in attempts/seal-0042.tst -token_in -CAfile tsa-roots.pem',
          '  openssl ts -verify -data events/event-0001.json -in events/event-0001.tst -token_in -CAfile tsa-roots.pem',
          '  openssl ts -reply -token_in -in bids/bid-0001.tst -text      # čas žiga (Time stamp)',
          '',
        ].join('\n'),
      ),
    },
  );
  return files;
}
