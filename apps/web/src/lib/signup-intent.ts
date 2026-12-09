/**
 * "Kupujem kot" chosen at sign-up. Kept in a cookie until the bidder fills in the profile,
 * which is where the bidder type is actually saved; the profile page reads it as the default.
 */
export const SIGNUP_BIDDER_TYPE_COOKIE = 'slobid_buyer_type';

export type SignupBidderType = 'PERSON' | 'COMPANY';

export function rememberSignupBidderType(type: SignupBidderType): void {
  document.cookie = `${SIGNUP_BIDDER_TYPE_COOKIE}=${type}; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
}

export function parseSignupBidderType(value: string | undefined): SignupBidderType | null {
  return value === 'PERSON' || value === 'COMPANY' ? value : null;
}
