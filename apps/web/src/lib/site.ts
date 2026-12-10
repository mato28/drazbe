export const SITE_NAME = 'Slobid';
export const SITE_TAGLINE = 'Javne dražbe premoženja v stečajnih postopkih';
export const SITE_DESCRIPTION =
  'Spletne javne dražbe nepremičnin iz stečajnih postopkov. Pregledno, varno in v skladu z ZFPPIPP: preverjeni dražitelji, zavezujoče ponudbe, celotna dokumentacija na enem mestu.';

export const PUBLIC_NAV = [
  { href: '/drazbe', label: 'Dražbe' },
  { href: '/kako-deluje', label: 'Kako deluje' },
] as const;

/** On the home page "Kako deluje" and "Za upravitelje" jump to its own sections (design Landing). */
export const HOME_NAV = [
  { href: '/drazbe', label: 'Dražbe' },
  { href: '#kako', label: 'Kako deluje' },
  { href: '#upravitelji', label: 'Za upravitelje' },
] as const;

/**
 * Target of "Dogovorite se za predstavitev" on the home page. The design leaves it open; the button
 * stays hidden until there is a real contact (e.g. a mailto: link).
 */
export const DEMO_REQUEST_HREF: string | null = null;

export const LEGAL_NAV = [
  { href: '/pogoji-uporabe', label: 'Splošni pogoji' },
  { href: '/varstvo-osebnih-podatkov', label: 'Zasebnost' },
  { href: '/piskotki', label: 'Piškotki' },
] as const;

/** Operator shown in the footer. Real company details are still to come (design/HANDOFF.md §7). */
export const COMPANY_NAME = 'Slobid';

export const publicDocumentUrl = (id: string): string => `/api/public/documents/${id}`;

/** "58.40" -> "58,40 m²" */
export function formatArea(areaM2: string | null): string | null {
  return areaM2 === null ? null : `${areaM2.replace('.', ',').replace(/,00$/, '')} m²`;
}
