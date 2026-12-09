import { PROPERTY_KIND_LABEL, PUBLIC_PHASE_LABEL, type PublicAuctionQuery } from '@domik/shared';

/** Filter values as they appear in the URL (all strings; euros, not cents). */
export interface FilterValues {
  vrsta?: string | undefined;
  kraj?: string | undefined;
  stanje?: string | undefined;
  nacin?: string | undefined;
  cenaOd?: string | undefined;
  cenaDo?: string | undefined;
}

export const FILTER_KEYS = ['vrsta', 'kraj', 'stanje', 'nacin', 'cenaOd', 'cenaDo'] as const;

export function toFilterValues(q: PublicAuctionQuery): FilterValues {
  const euros = (c: bigint | undefined) => (c === undefined ? undefined : (c / 100n).toString());
  return {
    vrsta: q.vrsta,
    kraj: q.kraj,
    stanje: q.stanje,
    nacin: q.nacin,
    cenaOd: euros(q.cenaOd),
    cenaDo: euros(q.cenaDo),
  };
}

export function filtersHref(v: FilterValues): string {
  const params = new URLSearchParams();
  for (const k of FILTER_KEYS) {
    const value = v[k]?.trim();
    if (value) params.set(k, value);
  }
  const qs = params.toString();
  return qs ? `/drazbe?${qs}` : '/drazbe';
}

const thousands = (euros: string) => euros.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Active filters as removable chips. */
export function activeChips(v: FilterValues): { key: string; label: string; href: string }[] {
  const chips: { key: string; label: string; href: string }[] = [];
  const without = (...keys: (keyof FilterValues)[]) => {
    const next: FilterValues = { ...v };
    for (const k of keys) next[k] = undefined;
    return filtersHref(next);
  };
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
  if (v.kraj) chips.push({ key: 'kraj', label: v.kraj, href: without('kraj') });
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
