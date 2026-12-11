import { Inject, Injectable, Logger } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { type Database, DRIZZLE } from '../db/database.module.js';
import { orders } from '../db/schema.js';
import type {
  OrderActions,
  OrderStatus,
  PaymentStatus,
  SimulatePaymentRequest,
} from './order.contract.js';
import { ensureOrderConfirmationOutbox } from './order-confirmation-outbox.js';
import { ORDER_JOBS, type OrderJobs } from './order-jobs.js';
import {
  decideExpiry,
  decidePaymentFailure,
  decidePaymentSuccess,
  decideRefund,
  getOrderActions,
  type TransitionConflictReason,
} from './order-lifecycle.js';

type DatabaseTransaction = Parameters<
  Parameters<Database['transaction']>[0]
>[0];

type LockedOrderRow = {
  id: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  totalMinor: number;
  expiresAt: Date;
  expiresInMs: string;
};

export type PaymentSimulationResult =
  | { outcome: 'paid' }
  | { outcome: 'failed' }
  | { outcome: 'already_paid' }
  | { outcome: 'expired' }
  | { outcome: 'conflict'; reason: TransitionConflictReason }
  | { outcome: 'not_found' };

export type RefundResult =
  | { outcome: 'refunded' }
  | { outcome: 'already_refunded' }
  | { outcome: 'conflict'; reason: TransitionConflictReason }
  | { outcome: 'not_found' };

export type ExpiryResult =
  | { outcome: 'expired' }
  | { outcome: 'noop'; remainingMs?: number }
  | { outcome: 'not_found' };

type PaymentTransition = {
  result: PaymentSimulationResult;
  amountMinor: number;
  enqueueConfirmation: boolean;
};

type RefundTransition = {
  result: RefundResult;
  amountMinor: number;
};

/**
 * Serialised order transitions. Every transition runs in one transaction that
 * locks the order row before deciding, so payment success, payment failure,
 * refund, and expiry can never overwrite each other. Deadline checks use the
 * database clock (`now()`), never the application clock.
 */
@Injectable()
export class OrderTransitionsService {
  private readonly logger = new Logger(OrderTransitionsService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    @Inject(ORDER_JOBS) private readonly orderJobs: OrderJobs,
  ) {}

  async simulatePayment(
    orderId: string,
    outcome: SimulatePaymentRequest['outcome'],
  ): Promise<PaymentSimulationResult> {
    const transition = await this.db.transaction(
      async (tx): Promise<PaymentTransition> => {
        const locked = await this.lockOrder(tx, orderId);

        if (!locked) {
          return {
            result: { outcome: 'not_found' },
            amountMinor: 0,
            enqueueConfirmation: false,
          };
        }

        const decision =
          outcome === 'success'
            ? decidePaymentSuccess(locked.order, locked.now)
            : decidePaymentFailure(locked.order, locked.now);

        switch (decision.action) {
          case 'pay':
            await this.markPaid(tx, orderId);
            return {
              result: { outcome: 'paid' },
              amountMinor: locked.order.totalMinor,
              enqueueConfirmation: await this.ensureConfirmationOutbox(
                tx,
                orderId,
              ),
            };
          case 'fail':
            await this.markFailed(tx, orderId);
            return {
              result: { outcome: 'failed' },
              amountMinor: locked.order.totalMinor,
              enqueueConfirmation: false,
            };
          case 'expire':
            await this.markExpired(tx, orderId);
            return {
              result: { outcome: 'expired' },
              amountMinor: locked.order.totalMinor,
              enqueueConfirmation: false,
            };
          case 'already_paid':
            return {
              result: { outcome: 'already_paid' },
              amountMinor: locked.order.totalMinor,
              enqueueConfirmation: await this.ensureConfirmationOutbox(
                tx,
                orderId,
              ),
            };
          case 'conflict':
            return {
              result: { outcome: 'conflict', reason: decision.reason },
              amountMinor: locked.order.totalMinor,
              enqueueConfirmation: false,
            };
        }
      },
    );

    this.deliverConfirmation(orderId, transition.enqueueConfirmation);

    if (transition.result.outcome === 'paid') {
      this.logger.log(
        `[payment] Simulated payment success order=${orderId} amount=${transition.amountMinor}`,
      );
    } else if (transition.result.outcome === 'failed') {
      this.logger.log(`[payment] Simulated payment failure order=${orderId}`);
    }

    return transition.result;
  }

  async refund(orderId: string): Promise<RefundResult> {
    const transition = await this.db.transaction(
      async (tx): Promise<RefundTransition> => {
        const locked = await this.lockOrder(tx, orderId);

        if (!locked) {
          return {
            result: { outcome: 'not_found' },
            amountMinor: 0,
          };
        }

        const decision = decideRefund(locked.order);

        switch (decision.action) {
          case 'refund':
            await this.markRefunded(tx, orderId, locked.order.totalMinor);
            return {
              result: { outcome: 'refunded' },
              amountMinor: locked.order.totalMinor,
            };
          case 'already_refunded':
            return {
              result: { outcome: 'already_refunded' },
              amountMinor: locked.order.totalMinor,
            };
          case 'conflict':
            return {
              result: { outcome: 'conflict', reason: decision.reason },
              amountMinor: locked.order.totalMinor,
            };
        }
      },
    );

    if (transition.result.outcome === 'refunded') {
      this.logger.log(
        `[payment] Simulated full refund order=${orderId} amount=${transition.amountMinor}`,
      );
    }

    return transition.result;
  }

  async expireOrder(orderId: string): Promise<ExpiryResult> {
    return this.db.transaction(async (tx) => {
      const locked = await this.lockOrder(tx, orderId);

      if (!locked) {
        return { outcome: 'not_found' };
      }

      if (decideExpiry(locked.order, locked.now) === 'noop') {
        if (locked.order.status !== 'awaiting_payment') {
          return { outcome: 'noop' };
        }

        // Still awaiting payment with a future deadline: this was an early
        // fire. The worker reschedules the active job in place using this
        // database-derived duration.
        return {
          outcome: 'noop',
          remainingMs: Math.max(0, Number(locked.order.expiresInMs)),
        };
      }

      await this.markExpired(tx, orderId);
      return { outcome: 'expired' };
    });
  }

  /** Server-authoritative action flags for a response, using the DB clock. */
  async findAvailableActions(orderId: string): Promise<OrderActions | null> {
    const [row] = await this.db
      .select({
        status: orders.status,
        paymentStatus: orders.paymentStatus,
        expiresAt: orders.expiresAt,
        // Raw SQL scalars come back as strings; the flag below is derived from
        // this exact database timestamp, not the application clock.
        now: sql<string>`now()`,
      })
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);

    if (!row) {
      return null;
    }

    return getOrderActions(
      {
        status: row.status,
        paymentStatus: row.paymentStatus,
        expiresAt: row.expiresAt,
      },
      new Date(row.now),
    );
  }

  private async lockOrder(
    tx: DatabaseTransaction,
    orderId: string,
  ): Promise<{ order: LockedOrderRow; now: Date } | null> {
    const [row] = await tx
      .select({
        id: orders.id,
        status: orders.status,
        paymentStatus: orders.paymentStatus,
        totalMinor: orders.totalMinor,
        expiresAt: orders.expiresAt,
        expiresInMs: sql<string>`extract(epoch from (${orders.expiresAt} - now())) * 1000`,
        now: sql<string>`now()`,
      })
      .from(orders)
      .where(eq(orders.id, orderId))
      .for('update');

    if (!row) {
      return null;
    }

    const { now, ...order } = row;

    return { order, now: new Date(now) };
  }

  /**
   * Writes the confirmation outbox row inside a savepoint, so a notification
   * failure rolls back only the notification and never the committed payment.
   * Returns true when the row exists and is still pending (safe to enqueue).
   */
  private async ensureConfirmationOutbox(
    tx: DatabaseTransaction,
    orderId: string,
  ): Promise<boolean> {
    try {
      return await tx.transaction(async (sp) => {
        const result = await ensureOrderConfirmationOutbox(sp, orderId);

        return result === 'inserted' || result === 'pending';
      });
    } catch (error) {
      this.logger.error(
        `Could not write confirmation email for order ${orderId}; reconciliation will repair it`,
        error instanceof Error ? error.stack : String(error),
      );
      return false;
    }
  }

  /** Enqueue without blocking the HTTP response; the outbox row is durable. */
  private deliverConfirmation(orderId: string, shouldEnqueue: boolean): void {
    if (!shouldEnqueue) {
      return;
    }

    void this.orderJobs.enqueueConfirmation(orderId).catch((error: unknown) => {
      this.logger.error(
        `Could not enqueue confirmation email for order ${orderId}`,
        error instanceof Error ? error.stack : String(error),
      );
    });
  }

  private async markPaid(
    tx: DatabaseTransaction,
    orderId: string,
  ): Promise<void> {
    await tx
      .update(orders)
      .set({
        status: 'confirmed',
        paymentStatus: 'paid',
        paidAt: sql`now()`,
        updatedAt: sql`now()`,
      })
      .where(eq(orders.id, orderId));
  }

  private async markFailed(
    tx: DatabaseTransaction,
    orderId: string,
  ): Promise<void> {
    await tx
      .update(orders)
      .set({
        paymentStatus: 'failed',
        updatedAt: sql`now()`,
      })
      .where(eq(orders.id, orderId));
  }

  private async markExpired(
    tx: DatabaseTransaction,
    orderId: string,
  ): Promise<void> {
    await tx
      .update(orders)
      .set({
        status: 'expired',
        paymentStatus: 'expired',
        updatedAt: sql`now()`,
      })
      .where(eq(orders.id, orderId));
  }

  private async markRefunded(
    tx: DatabaseTransaction,
    orderId: string,
    totalMinor: number,
  ): Promise<void> {
    await tx
      .update(orders)
      .set({
        status: 'refunded',
        paymentStatus: 'refunded',
        refundedAt: sql`now()`,
        refundAmountMinor: totalMinor,
        updatedAt: sql`now()`,
      })
      .where(eq(orders.id, orderId));
  }
}
