export const SITE_NAME = 'Slobid';
export const SITE_TAGLINE = 'Spletne dražbe stečajnega premoženja';
export const SITE_DESCRIPTION =
  'Javne dražbe premoženja iz stečajnih postopkov v Sloveniji: nepremičnine, vozila, stroji in zaloge. Prodajajo stečajni upravitelji, dražite prek spleta.';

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

/** Operator's contact address (footer, trustee access, demo requests). */
export const CONTACT_EMAIL = 'info@slobid.si';

/** Where trustees ask for an account (licence check, then the operator opens it). */
export const TRUSTEE_ACCESS_PATH = '/dostop-za-upravitelje';

/** Target of "Dogovorite se za predstavitev" on the home page (hidden when null). */
export const DEMO_REQUEST_HREF: string | null = TRUSTEE_ACCESS_PATH;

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
