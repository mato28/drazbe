import { describe, expect, it } from 'vitest';
import { bankFromIban } from './banks';

describe('bankFromIban', () => {
  it('finds the bank from the first two digits of the account', () => {
    expect(bankFromIban('SI56 0201 0001 2345 678')).toBe('NLB d.d.');
    expect(bankFromIban('si56041000001234567')).toBe('OTP banka d.d.');
    expect(bankFromIban('SI56 6100 0000 1234 567')).toBe('Delavska hranilnica d.d.');
  });

  it('is undefined for unknown codes, partial input and foreign IBANs', () => {
    expect(bankFromIban('SI56 9900 0000 0000 000')).toBeUndefined();
    expect(bankFromIban('SI5')).toBeUndefined();
    expect(bankFromIban('AT61 1904 3002 3457 3201')).toBeUndefined();
  });
});
