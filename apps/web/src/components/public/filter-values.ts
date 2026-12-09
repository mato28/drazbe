import {
  LOT_CATEGORY_LABEL,
  LOT_TYPE_SLUG,
  lotTypeFromSlug,
  PROPERTY_KIND_LABEL,
  PUBLIC_PHASE_LABEL,
  type PublicAuctionQuery,
} from '@domik/shared';

/** Filter values as they appear in the URL (all strings; euros, not cents). */
export interface FilterValues {
  /** Category slug, e.g. "vozila". */
  kategorija?: string | undefined;
  vrsta?: string | undefined;
  kraj?: string | undefined;
  stanje?: string | undefined;
  nacin?: string | undefined;
  cenaOd?: string | undefined;
  cenaDo?: string | undefined;
  q?: string | undefined;
  razvrsti?: string | undefined;
  povrsinaOd?: string | undefined;
  povrsinaDo?: string | undefined;
  podCenitvijo?: string | undefined;
  konec?: string | undefined;
}

export const FILTER_KEYS = [
  'q',
  'kategorija',
  'vrsta',
  'povrsinaOd',
  'povrsinaDo',
  'kraj',
  'cenaOd',
  'cenaDo',
  'podCenitvijo',
  'konec',
  'stanje',
  'nacin',
  'razvrsti',
] as const;

export function toFilterValues(q: PublicAuctionQuery): FilterValues {
  const euros = (c: bigint | undefined) => (c === undefined ? undefined : (c / 100n).toString());
  return {
    kategorija: q.kategorija && LOT_TYPE_SLUG[q.kategorija],
    vrsta: q.vrsta,
    kraj: q.kraj,
    stanje: q.stanje,
    nacin: q.nacin,
    cenaOd: euros(q.cenaOd),
    cenaDo: euros(q.cenaDo),
    q: q.q,
    razvrsti: q.razvrsti,
    povrsinaOd: q.povrsinaOd?.toString(),
    povrsinaDo: q.povrsinaDo?.toString(),
    podCenitvijo: q.podCenitvijo?.toString(),
    konec: q.konec,
  };
}

/** Query string for the count endpoint and links (without the leading "?"). */
export function filtersQuery(v: FilterValues): string {
  const params = new URLSearchParams();
  for (const k of FILTER_KEYS) {
    const value = v[k]?.trim();
    if (value) params.set(k, value);
  }
  return params.toString();
}

export function filtersHref(v: FilterValues): string {
  const qs = filtersQuery(v);
  return qs ? `/drazbe?${qs}` : '/drazbe';
}

/** Real-estate filters (kind, area) only apply while that category is chosen. */
export const REAL_ESTATE_SLUG = LOT_TYPE_SLUG.REAL_ESTATE;

/** Values after changing one filter; leaving real estate drops its kind and area filters. */
export function withFilter(
  v: FilterValues,
  key: keyof FilterValues,
  value: string | undefined,
): FilterValues {
  const next = { ...v, [key]: value };
  if (key === 'kategorija' && value !== REAL_ESTATE_SLUG) {
    next.vrsta = undefined;
    next.povrsinaOd = undefined;
    next.povrsinaDo = undefined;
  }
  return next;
}

export const END_WINDOW_LABEL: Record<string, string> = { danes: 'Danes', '7dni': 'V 7 dneh' };

const thousands = (euros: string) => euros.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Active filters as removable chips. */
export function activeChips(v: FilterValues): { key: string; label: string; href: string }[] {
  const chips: { key: string; label: string; href: string }[] = [];
  const without = (...keys: (keyof FilterValues)[]) => {
    const next: FilterValues = { ...v };
    for (const k of keys) next[k] = undefined;
    return filtersHref(next);
  };
  const category = v.kategorija ? lotTypeFromSlug(v.kategorija) : undefined;
  if (category)
    chips.push({
      key: 'kategorija',
      label: LOT_CATEGORY_LABEL[category],
      href: filtersHref(withFilter(v, 'kategorija', undefined)),
    });
  if (v.vrsta)
    chips.push({
      key: 'vrsta',
      label: PROPERTY_KIND_LABEL[v.vrsta as keyof typeof PROPERTY_KIND_LABEL],
      href: without('vrsta'),
    });
  if (v.cenaOd || v.cenaDo) {
    const label =
      v.cenaOd && v.cenaDo
        ? `${thousands(v.cenaOd)} – ${thousands(v.cenaDo)} €`
        : v.cenaOd
          ? `Od ${thousands(v.cenaOd)} €`
          : `Do ${thousands(v.cenaDo ?? '')} €`;
    chips.push({ key: 'cena', label, href: without('cenaOd', 'cenaDo') });
  }
  if (v.q) chips.push({ key: 'q', label: `»${v.q}«`, href: without('q') });
  if (v.povrsinaOd || v.povrsinaDo) {
    const label =
      v.povrsinaOd && v.povrsinaDo
        ? `${thousands(v.povrsinaOd)} – ${thousands(v.povrsinaDo)} m²`
        : v.povrsinaOd
          ? `Od ${thousands(v.povrsinaOd)} m²`
          : `Do ${thousands(v.povrsinaDo ?? '')} m²`;
    chips.push({ key: 'povrsina', label, href: without('povrsinaOd', 'povrsinaDo') });
  }
  if (v.kraj) chips.push({ key: 'kraj', label: v.kraj, href: without('kraj') });
  if (v.podCenitvijo)
    chips.push({
      key: 'podCenitvijo',
      label: `${v.podCenitvijo} %+ pod cenitvijo`,
      href: without('podCenitvijo'),
    });
  const endLabel = v.konec ? END_WINDOW_LABEL[v.konec] : undefined;
  if (endLabel)
    chips.push({ key: 'konec', label: `Konec: ${endLabel.toLowerCase()}`, href: without('konec') });
  if (v.stanje)
    chips.push({
      key: 'stanje',
      label: PUBLIC_PHASE_LABEL[v.stanje as keyof typeof PUBLIC_PHASE_LABEL],
      href: without('stanje'),
    });
  if (v.nacin)
    chips.push({
      key: 'nacin',
      label: v.nacin === 'ASCENDING' ? 'Navzgor' : 'Navzdol',
      href: without('nacin'),
    });
  return chips;
}
