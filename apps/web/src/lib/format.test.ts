import { describe, expect, it } from 'vitest';
import { formatBidCount } from './format';

describe('formatBidCount', () => {
  it('uses the Slovenian singular, dual and plural forms', () => {
    expect([1, 2, 3, 4, 5, 11, 101, 102, 104, 112].map(formatBidCount)).toEqual([
      '1 ponudba',
      '2 ponudbi',
      '3 ponudbe',
      '4 ponudbe',
      '5 ponudb',
      '11 ponudb',
      '101 ponudba',
      '102 ponudbi',
      '104 ponudbe',
      '112 ponudb',
    ]);
  });
});
