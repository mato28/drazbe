import { z } from 'zod';
import { AUCTION_TYPES } from './auctions';
import { lotTypeFromSlug, PROPERTY_KINDS } from './lots';

/** What a visitor sees instead of the internal auction status. */
export const PUBLIC_PHASES = [
  'REGISTRATION_OPEN',
  'REGISTRATION_CLOSED',
  'LIVE',
  'ENDED',
  'UNSUCCESSFUL',
  'CANCELLED',
] as const;
export type PublicPhase = (typeof PUBLIC_PHASES)[number];

export const PUBLIC_PHASE_LABEL: Record<PublicPhase, string> = {
  REGISTRATION_OPEN: 'Prijave odprte',
  REGISTRATION_CLOSED: 'Prijave zaključene',
  LIVE: 'Dražba poteka',
  ENDED: 'Zaključena',
  UNSUCCESSFUL: 'Neuspešna',
  CANCELLED: 'Preklicana',
};

/** Phases offered in the list filter (finished auctions are not listed). */
export const LISTED_PHASES = ['REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'LIVE'] as const;

export const PUBLIC_PAGE_SIZE = 12;

/** List order ("Najprej se končajo" is the default when absent). */
export const PUBLIC_SORTS = ['konec', 'cena', 'novo'] as const;
export type PublicSort = (typeof PUBLIC_SORTS)[number];
export const PUBLIC_SORT_LABEL: Record<PublicSort, string> = {
  konec: 'Najprej se končajo',
  cena: 'Najnižja cena',
  novo: 'Najnovejše',
};

/** "Pod cenitvijo": starting price at least this many % below the appraised value. */
export const BELOW_APPRAISAL_STEPS = ['10', '20', '30'] as const;

/** "Konec dražbe": ends by the end of today, or within 7 days. */
export const END_WINDOWS = ['danes', '7dni'] as const;
export type EndWindow = (typeof END_WINDOWS)[number];

const wholeEuros = z
  .string()
  .trim()
  .regex(/^\d{1,12}$/)
  .transform((v) => BigInt(v) * 100n);

const wholeNumber = z
  .string()
  .trim()
  .regex(/^\d{1,7}$/)
  .transform(Number);

/**
 * Query string of the public auction list (Slovenian parameter names).
 * Lenient on purpose: an unknown or malformed value is ignored rather than an error,
 * so hand-edited and stale links still work.
 */
export const publicAuctionQuerySchema = z.object({
  /** Category slug (`vozila`, …), parsed to a LotType. */
  kategorija: z
    .string()
    .transform((v) => lotTypeFromSlug(v.trim()))
    .optional()
    .catch(undefined),
  /** Kind of real estate; only applies to real estate. */
  vrsta: z.enum(PROPERTY_KINDS).optional().catch(undefined),
  kraj: z.string().trim().min(1).max(100).optional().catch(undefined),
  nacin: z.enum(AUCTION_TYPES).optional().catch(undefined),
  stanje: z.enum(LISTED_PHASES).optional().catch(undefined),
  cenaOd: wholeEuros.optional().catch(undefined),
  cenaDo: wholeEuros.optional().catch(undefined),
  /** Free text: lot title, town or the court case number (opravilna št.). */
  q: z.string().trim().min(1).max(100).optional().catch(undefined),
  razvrsti: z.enum(PUBLIC_SORTS).optional().catch(undefined),
  povrsinaOd: wholeNumber.optional().catch(undefined),
  povrsinaDo: wholeNumber.optional().catch(undefined),
  podCenitvijo: z.enum(BELOW_APPRAISAL_STEPS).transform(Number).optional().catch(undefined),
  konec: z.enum(END_WINDOWS).optional().catch(undefined),
  stran: z.coerce.number().int().min(1).max(10_000).catch(1),
});
export type PublicAuctionQuery = z.infer<typeof publicAuctionQuerySchema>;

/** GET /api/public/auctions/count — matches for the current list filters. */
export const publicAuctionCountSchema = z.object({ total: z.number().int().min(0) });
export type PublicAuctionCount = z.infer<typeof publicAuctionCountSchema>;
