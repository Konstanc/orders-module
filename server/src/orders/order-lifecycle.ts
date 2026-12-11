import type {
  OrderActions,
  OrderStatus,
  PaymentStatus,
} from './order.contract.js';

/**
 * The subset of an order the lifecycle rules need. `expiresAt` must be
 * compared against a database clock (`now()`), never `Date.now()`, so every
 * caller passes the timestamp that was read in the same query.
 */
export type OrderLifecycleSnapshot = {
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  expiresAt: Date;
};

export type TransitionConflictReason =
  'already_paid' | 'refunded' | 'expired' | 'not_payable';

export type PaymentSuccessDecision =
  | { action: 'pay' }
  | { action: 'already_paid' }
  | { action: 'expire' }
  | { action: 'conflict'; reason: TransitionConflictReason };

export type PaymentFailureDecision =
  | { action: 'fail' }
  | { action: 'expire' }
  | { action: 'conflict'; reason: TransitionConflictReason };

export type RefundDecision =
  | { action: 'refund' }
  | { action: 'already_refunded' }
  | { action: 'conflict'; reason: TransitionConflictReason };

export type ExpiryDecision = 'expire' | 'noop';

function hasDeadlinePassed(order: OrderLifecycleSnapshot, now: Date): boolean {
  return order.expiresAt.getTime() <= now.getTime();
}

/** True while the customer may still pay or retry a failed payment. */
export function isPaymentWindowOpen(
  order: OrderLifecycleSnapshot,
  now: Date,
): boolean {
  return (
    order.status === 'awaiting_payment' &&
    (order.paymentStatus === 'pending' || order.paymentStatus === 'failed') &&
    !hasDeadlinePassed(order, now)
  );
}

/** Server-authoritative flags, derived from the same clock as transitions. */
export function getOrderActions(
  order: OrderLifecycleSnapshot,
  now: Date,
): OrderActions {
  return {
    canPay: isPaymentWindowOpen(order, now),
    canRefund: order.status === 'confirmed' && order.paymentStatus === 'paid',
  };
}

/**
 * Decides what a successful simulated payment does. An overdue unpaid order
 * is expired rather than paid; a refunded or already-expired order conflicts.
 */
export function decidePaymentSuccess(
  order: OrderLifecycleSnapshot,
  now: Date,
): PaymentSuccessDecision {
  if (order.status === 'confirmed' && order.paymentStatus === 'paid') {
    return { action: 'already_paid' };
  }

  if (order.status === 'refunded') {
    return { action: 'conflict', reason: 'refunded' };
  }

  if (order.status === 'expired') {
    return { action: 'conflict', reason: 'expired' };
  }

  if (order.status === 'awaiting_payment') {
    if (hasDeadlinePassed(order, now)) {
      return { action: 'expire' };
    }

    if (order.paymentStatus === 'pending' || order.paymentStatus === 'failed') {
      return { action: 'pay' };
    }
  }

  return { action: 'conflict', reason: 'not_payable' };
}

/**
 * Decides what a failed simulated payment does. Failure is retryable while the
 * window is open; an overdue order is expired instead of being marked failed.
 */
export function decidePaymentFailure(
  order: OrderLifecycleSnapshot,
  now: Date,
): PaymentFailureDecision {
  if (order.status === 'awaiting_payment') {
    if (hasDeadlinePassed(order, now)) {
      return { action: 'expire' };
    }

    if (order.paymentStatus === 'pending' || order.paymentStatus === 'failed') {
      return { action: 'fail' };
    }

    return { action: 'conflict', reason: 'not_payable' };
  }

  if (order.status === 'confirmed' && order.paymentStatus === 'paid') {
    return { action: 'conflict', reason: 'already_paid' };
  }

  if (order.status === 'refunded') {
    return { action: 'conflict', reason: 'refunded' };
  }

  return { action: 'conflict', reason: 'expired' };
}

/** Only a paid, confirmed order can be refunded, and refunds are idempotent. */
export function decideRefund(order: OrderLifecycleSnapshot): RefundDecision {
  if (order.status === 'confirmed' && order.paymentStatus === 'paid') {
    return { action: 'refund' };
  }

  if (order.status === 'refunded' && order.paymentStatus === 'refunded') {
    return { action: 'already_refunded' };
  }

  if (order.status === 'expired') {
    return { action: 'conflict', reason: 'expired' };
  }

  return { action: 'conflict', reason: 'not_payable' };
}

/**
 * Expiry only applies to an unpaid order whose deadline has passed. Paid,
 * refunded, and already-expired orders are left untouched.
 */
export function decideExpiry(
  order: OrderLifecycleSnapshot,
  now: Date,
): ExpiryDecision {
  return order.status === 'awaiting_payment' && hasDeadlinePassed(order, now)
    ? 'expire'
    : 'noop';
}
