/**
 * Every cookie the site sets. All are strictly necessary (sign-in), so no consent is asked;
 * anything else (analytics, embeds) would need prior consent and a change here.
 */
// LEGAL-REVIEW: cookie notice — only strictly necessary cookies, information without consent (ZEKom-2 art. 236) — see docs/legal-review.md
export const COOKIES = [
  {
    name: 'better-auth.session_token',
    purpose: 'Ohranja vašo prijavo, da vam ni treba vnašati gesla na vsaki strani.',
    duration: '7 dni oziroma do odjave',
  },
  {
    name: 'better-auth.session_data',
    purpose: 'Kratkotrajno hrani podatke o prijavi, da se strani hitreje naložijo.',
    duration: '5 minut',
  },
] as const;

/** localStorage key remembering that the cookie notice was dismissed (not a cookie). */
export const COOKIE_NOTICE_KEY = 'slobid.piskotki';
