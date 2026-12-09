import { describe, expect, it } from 'vitest';
import { myAuctionState, type MyAuctionStateInput, myAuctionTab } from './overview';

const base: MyAuctionStateInput = {
  auction: { status: 'PUBLISHED', leadingRegistrationId: null },
  registration: { id: 'r1', status: 'APPROVED', depositStatus: 'PAID', isPreemptionHolder: false },
  myBidCents: null,
  isBuyer: false,
};
const state = (
  a: Partial<MyAuctionStateInput['auction']>,
  r: Partial<MyAuctionStateInput['registration']> = {},
  rest: Partial<Pick<MyAuctionStateInput, 'myBidCents' | 'isBuyer'>> = {},
) =>
  myAuctionState({
    ...base,
    ...rest,
    auction: { ...base.auction, ...a },
    registration: { ...base.registration, ...r },
  });

describe('myAuctionState', () => {
  it('before the start: deposit, review, approved', () => {
    expect(state({}, { status: 'PENDING', depositStatus: 'PENDING' })).toBe('DEPOSIT_PENDING');
    expect(state({}, { status: 'PENDING', depositStatus: 'PAID' })).toBe('IN_REVIEW');
    expect(state({ status: 'REGISTRATION_CLOSED' })).toBe('APPROVED');
    expect(state({}, { status: 'REJECTED' })).toBe('REJECTED');
  });

  it('live: leading, outbid, no bid yet', () => {
    expect(state({ status: 'LIVE', leadingRegistrationId: 'r1' }, {}, { myBidCents: 5n })).toBe(
      'LEADING',
    );
    expect(state({ status: 'LIVE', leadingRegistrationId: 'r2' }, {}, { myBidCents: 5n })).toBe(
      'OUTBID',
    );
    expect(state({ status: 'LIVE', leadingRegistrationId: 'r2' })).toBe('LIVE');
  });

  it('an auction that started without their approval is lost', () => {
    expect(state({ status: 'LIVE' }, { status: 'PENDING', depositStatus: 'PENDING' })).toBe('LOST');
  });

  it('pre-emption: leader waits, holders may match, others lost', () => {
    expect(state({ status: 'PREEMPTION', leadingRegistrationId: 'r1' })).toBe(
      'AWAITING_PREEMPTION',
    );
    expect(
      state({ status: 'PREEMPTION', leadingRegistrationId: 'r2' }, { isPreemptionHolder: true }),
    ).toBe('CAN_MATCH');
    expect(state({ status: 'PREEMPTION', leadingRegistrationId: 'r2' })).toBe('LOST');
  });

  it('ended: buyer or leader won, others lost', () => {
    expect(state({ status: 'ENDED', leadingRegistrationId: 'r2' }, {}, { isBuyer: true })).toBe(
      'WON',
    );
    expect(state({ status: 'ENDED', leadingRegistrationId: 'r1' })).toBe('WON');
    expect(state({ status: 'ENDED', leadingRegistrationId: 'r2' })).toBe('LOST');
    expect(state({ status: 'UNSUCCESSFUL' })).toBe('UNSUCCESSFUL');
    expect(state({ status: 'CANCELLED' })).toBe('CANCELLED');
  });

  it('tabs', () => {
    expect(myAuctionTab('LEADING')).toBe('active');
    expect(myAuctionTab('CAN_MATCH')).toBe('active');
    expect(myAuctionTab('AWAITING_PREEMPTION')).toBe('closed');
    expect(myAuctionTab('LOST')).toBe('closed');
  });
});
