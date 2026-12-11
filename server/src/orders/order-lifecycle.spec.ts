import type {
  OrderLifecycleSnapshot,
  TransitionConflictReason,
} from './order-lifecycle.js';
import {
  decideExpiry,
  decidePaymentFailure,
  decidePaymentSuccess,
  decideRefund,
  getOrderActions,
  isPaymentWindowOpen,
} from './order-lifecycle.js';

const now = new Date('2026-01-01T12:00:00.000Z');
const future = new Date('2026-01-01T12:10:00.000Z');
const past = new Date('2026-01-01T11:59:59.999Z');

function order(
  overrides: Partial<OrderLifecycleSnapshot> = {},
): OrderLifecycleSnapshot {
  return {
    status: 'awaiting_payment',
    paymentStatus: 'pending',
    expiresAt: future,
    ...overrides,
  };
}

function conflict(reason: TransitionConflictReason) {
  return { action: 'conflict', reason };
}

describe('order lifecycle', () => {
  describe('isPaymentWindowOpen', () => {
    it('is open for a pending order before the deadline', () => {
      expect(isPaymentWindowOpen(order(), now)).toBe(true);
    });

    it('is open for a retry after a failed payment', () => {
      expect(isPaymentWindowOpen(order({ paymentStatus: 'failed' }), now)).toBe(
        true,
      );
    });

    it('is closed at the deadline boundary', () => {
      expect(isPaymentWindowOpen(order({ expiresAt: now }), now)).toBe(false);
    });

    it('is closed for paid, refunded, and already-expired orders', () => {
      expect(
        isPaymentWindowOpen(
          order({ status: 'confirmed', paymentStatus: 'paid' }),
          now,
        ),
      ).toBe(false);
      expect(
        isPaymentWindowOpen(
          order({ status: 'refunded', paymentStatus: 'refunded' }),
          now,
        ),
      ).toBe(false);
      expect(
        isPaymentWindowOpen(
          order({ status: 'expired', paymentStatus: 'expired' }),
          now,
        ),
      ).toBe(false);
    });
  });

  describe('getOrderActions', () => {
    it('allows paying only while the window is open', () => {
      expect(getOrderActions(order(), now)).toEqual({
        canPay: true,
        canRefund: false,
      });
      expect(getOrderActions(order({ expiresAt: past }), now)).toEqual({
        canPay: false,
        canRefund: false,
      });
    });

    it('allows refunding only a paid, confirmed order', () => {
      expect(
        getOrderActions(
          order({ status: 'confirmed', paymentStatus: 'paid' }),
          now,
        ),
      ).toEqual({ canPay: false, canRefund: true });
      expect(
        getOrderActions(
          order({ status: 'refunded', paymentStatus: 'refunded' }),
          now,
        ),
      ).toEqual({ canPay: false, canRefund: false });
    });

    it('closes payment for an overdue order still stored as awaiting_payment', () => {
      expect(
        getOrderActions(
          order({ status: 'awaiting_payment', paymentStatus: 'pending' }),
          new Date('2026-01-01T12:30:00.000Z'),
        ).canPay,
      ).toBe(false);
    });
  });

  describe('decidePaymentSuccess', () => {
    it('pays a pending order before the deadline', () => {
      expect(decidePaymentSuccess(order(), now)).toEqual({ action: 'pay' });
    });

    it('pays a retry after a failed payment', () => {
      expect(
        decidePaymentSuccess(order({ paymentStatus: 'failed' }), now),
      ).toEqual({ action: 'pay' });
    });

    it('is idempotent for an already-paid order', () => {
      expect(
        decidePaymentSuccess(
          order({ status: 'confirmed', paymentStatus: 'paid' }),
          now,
        ),
      ).toEqual({ action: 'already_paid' });
    });

    it('expires an overdue order instead of paying it', () => {
      expect(decidePaymentSuccess(order({ expiresAt: past }), now)).toEqual({
        action: 'expire',
      });
    });

    it('expires an order exactly at the deadline', () => {
      expect(decidePaymentSuccess(order({ expiresAt: now }), now)).toEqual({
        action: 'expire',
      });
    });

    it('rejects refunded and already-expired orders', () => {
      expect(
        decidePaymentSuccess(
          order({ status: 'refunded', paymentStatus: 'refunded' }),
          now,
        ),
      ).toEqual(conflict('refunded'));
      expect(
        decidePaymentSuccess(
          order({ status: 'expired', paymentStatus: 'expired' }),
          now,
        ),
      ).toEqual(conflict('expired'));
    });
  });

  describe('decidePaymentFailure', () => {
    it('marks a pending order as failed while the window is open', () => {
      expect(decidePaymentFailure(order(), now)).toEqual({ action: 'fail' });
    });

    it('allows another failure after a failed payment', () => {
      expect(
        decidePaymentFailure(order({ paymentStatus: 'failed' }), now),
      ).toEqual({ action: 'fail' });
    });

    it('expires an overdue order instead of marking it failed', () => {
      expect(decidePaymentFailure(order({ expiresAt: past }), now)).toEqual({
        action: 'expire',
      });
    });

    it('expires an order exactly at the deadline instead of marking it failed', () => {
      expect(decidePaymentFailure(order({ expiresAt: now }), now)).toEqual({
        action: 'expire',
      });
    });

    it('rejects paid, refunded, and already-expired orders', () => {
      expect(
        decidePaymentFailure(
          order({ status: 'confirmed', paymentStatus: 'paid' }),
          now,
        ),
      ).toEqual(conflict('already_paid'));
      expect(
        decidePaymentFailure(
          order({ status: 'refunded', paymentStatus: 'refunded' }),
          now,
        ),
      ).toEqual(conflict('refunded'));
      expect(
        decidePaymentFailure(
          order({ status: 'expired', paymentStatus: 'expired' }),
          now,
        ),
      ).toEqual(conflict('expired'));
    });
  });

  describe('decideRefund', () => {
    it('refunds a paid, confirmed order', () => {
      expect(
        decideRefund(order({ status: 'confirmed', paymentStatus: 'paid' })),
      ).toEqual({ action: 'refund' });
    });

    it('is idempotent for an already-refunded order', () => {
      expect(
        decideRefund(order({ status: 'refunded', paymentStatus: 'refunded' })),
      ).toEqual({ action: 'already_refunded' });
    });

    it('rejects unpaid, failed, and expired orders', () => {
      expect(decideRefund(order())).toEqual(conflict('not_payable'));
      expect(decideRefund(order({ paymentStatus: 'failed' }))).toEqual(
        conflict('not_payable'),
      );
      expect(
        decideRefund(order({ status: 'expired', paymentStatus: 'expired' })),
      ).toEqual(conflict('expired'));
    });
  });

  describe('decideExpiry', () => {
    it('expires an overdue unpaid order', () => {
      expect(decideExpiry(order({ expiresAt: past }), now)).toBe('expire');
    });

    it('expires exactly at the deadline', () => {
      expect(decideExpiry(order({ expiresAt: now }), now)).toBe('expire');
    });

    it('does nothing before the deadline', () => {
      expect(decideExpiry(order(), now)).toBe('noop');
    });

    it('never touches paid, refunded, or already-expired orders', () => {
      expect(
        decideExpiry(
          order({
            status: 'confirmed',
            paymentStatus: 'paid',
            expiresAt: past,
          }),
          now,
        ),
      ).toBe('noop');
      expect(
        decideExpiry(
          order({
            status: 'refunded',
            paymentStatus: 'refunded',
            expiresAt: past,
          }),
          now,
        ),
      ).toBe('noop');
      expect(
        decideExpiry(
          order({
            status: 'expired',
            paymentStatus: 'expired',
            expiresAt: past,
          }),
          now,
        ),
      ).toBe('noop');
    });
  });
});
