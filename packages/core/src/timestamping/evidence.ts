import { type X509Certificate } from 'node:crypto';
import { bidHashPreimage } from '../bidding/hash';
import { type ServiceContext } from '../context';

export interface EvidenceFile {
  name: string;
  bytes: Uint8Array;
}

const text = (s: string) => new TextEncoder().encode(s);

/**
 * Evidence package of an auction's bid log for an independent expert: per bid the exact
 * hashed text and its RFC 3161 token, plus the TSA roots and instructions. Everything can be
 * checked with stock OpenSSL, without trusting this platform's code.
 */
export async function exportBidEvidence(
  ctx: Pick<ServiceContext, 'uow'>,
  auctionId: string,
  trustAnchors: readonly X509Certificate[],
): Promise<EvidenceFile[] | null> {
  const auction = await ctx.uow.repos.auctions.findById(auctionId);
  if (!auction) return null;
  const bids = await ctx.uow.repos.bids.listByAuctionWithPseudonym(auctionId);
  const files: EvidenceFile[] = [];
  const index: string[] = [];
  for (const b of bids) {
    const base = `bid-${String(b.seq).padStart(4, '0')}`;
    files.push({ name: `${base}.txt`, bytes: text(bidHashPreimage(b)) });
    if (b.tsaToken) files.push({ name: `${base}.tst`, bytes: Buffer.from(b.tsaToken, 'base64') });
    index.push(`${base}\t${b.hash}\t${b.serverTime.toISOString()}\t${b.tsaToken ? 'TSA' : '-'}`);
  }
  files.push({
    name: 'tsa-roots.pem',
    bytes: text(trustAnchors.map((c) => c.toString()).join('')),
  });
  files.push({
    name: 'bids.tsv',
    bytes: text(`file\tsha256\tserverTime\ttimestamp\n${index.join('\n')}\n`),
  });
  files.push({
    name: 'README.txt',
    bytes: text(
      [
        `Dokazno gradivo dnevnika ponudb, dražba ${auctionId}`,
        '',
        'bid-NNNN.txt  natančno besedilo, iz katerega je izračunana zgoščena vrednost ponudbe:',
        '              prejšnji hash|id dražbe|oznaka dražitelja|znesek v centih|čas strežnika|zap. št.',
        '              (prejšnji hash prve ponudbe = sha256(id dražbe))',
        'bid-NNNN.tst  časovni žig RFC 3161 (TimeStampToken, DER) nad sha256(bid-NNNN.txt)',
        'tsa-roots.pem korenska potrdila izdajatelja časovnih žigov',
        '',
        'Preverjanje posamezne ponudbe (OpenSSL):',
        '  openssl dgst -sha256 bid-0001.txt',
        '  openssl ts -verify -data bid-0001.txt -token_in -in bid-0001.tst -CAfile tsa-roots.pem',
        '  openssl ts -reply -token_in -in bid-0001.tst -text      # čas žiga (Time stamp)',
        '',
        'Veriga: prvo polje v bid-NNNN.txt mora biti enako sha256 datoteke bid-(NNNN-1).txt.',
        '',
      ].join('\n'),
    ),
  });
  return files;
}
