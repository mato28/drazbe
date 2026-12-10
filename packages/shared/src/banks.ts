/**
 * Slovenian banks by the first two digits of the account number (the bank's national
 * identification code, positions 5–6 of a SI56 IBAN). Source: Banka Slovenije, "Seznam
 * identifikacijskih oznak PPS" (bsi.si), checked 2026-12.
 */
const SI_BANKS: Record<string, string> = {
  '01': 'Banka Slovenije',
  '02': 'NLB d.d.',
  '04': 'OTP banka d.d.',
  '07': 'Gorenjska banka d.d.',
  '10': 'Banka Intesa Sanpaolo d.d.',
  '19': 'Deželna banka Slovenije d.d.',
  '29': 'UniCredit Banka Slovenija d.d.',
  '30': 'NLB d.d.',
  '33': 'Addiko Bank d.d.',
  '34': 'Banka Sparkasse d.d.',
  '35': 'BKS Bank AG, bančna podružnica',
  '38': 'SID banka d.d.',
  '60': 'Hranilnica LON d.d.',
  '61': 'Delavska hranilnica d.d.',
  '64': 'Primorska hranilnica Vipava d.d.',
};

/** The bank of a Slovenian IBAN ("SI56 0510 …" with or without spaces), if known. */
export function bankFromIban(iban: string): string | undefined {
  const compact = iban.replace(/\s/g, '').toUpperCase();
  const m = /^SI\d{2}(\d{2})/.exec(compact);
  return m?.[1] ? SI_BANKS[m[1]] : undefined;
}
