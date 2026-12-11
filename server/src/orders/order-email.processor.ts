import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq, sql } from 'drizzle-orm';
import { type Database, DRIZZLE } from '../db/database.module.js';
import { orderEmails } from '../db/schema.js';
import type { EmailStatus } from './order.contract.js';
import { readOrderBackgroundConfig } from './order-background.config.js';
import {
  PermanentEmailError,
  SimulatedEmailService,
} from './simulated-email.service.js';

type DatabaseTransaction = Parameters<
  Parameters<Database['transaction']>[0]
>[0];

type OrderEmailRow = typeof orderEmails.$inferSelect;

export type ProcessedOrderEmail =
  | { outcome: 'sent' }
  | { outcome: 'skipped'; status?: EmailStatus }
  | { outcome: 'missing' }
  | {
      outcome: 'transient';
      attempts: number;
      error: string;
      finalAttempt: boolean;
    }
  | { outcome: 'permanent'; attempts: number; error: string };

/**
 * Shared outbox processor used by both the BullMQ email worker and the direct
 * reconciliation delivery path. A row is locked while it is processed, so two
 * sweep senders cannot send the same row twice.
 */
@Injectable()
export class OrderEmailProcessor {
  private readonly logger = new Logger(OrderEmailProcessor.name);
  private readonly backoffMs: number;

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly emailService: SimulatedEmailService,
    configService: ConfigService,
  ) {
    this.backoffMs = readOrderBackgroundConfig(configService).emailBackoffMs;
  }

  /**
   * BullMQ path. The payment/outbox row is identified by its order because the
   * job ID is derived from it and a retried payment must not create a second
   * confirmation.
   */
  async processByOrderId(
    orderId: string,
    finalAttempt: boolean,
  ): Promise<ProcessedOrderEmail> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(orderEmails)
        .where(
          and(
            eq(orderEmails.orderId, orderId),
            eq(orderEmails.type, 'order_confirmation'),
          ),
        )
        .for('update');

      if (!row) {
        return { outcome: 'missing' };
      }

      return this.processLockedRow(tx, row, finalAttempt);
    });
  }

  /**
   * Direct sweep path. Re-checks the row is still pending and due while holding
   * its lock. `SKIP LOCKED` lets another sweep instance pick a different row.
   */
  async processDueById(
    orderEmailId: string,
    finalAttempt = false,
  ): Promise<ProcessedOrderEmail> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(orderEmails)
        .where(
          and(
            eq(orderEmails.id, orderEmailId),
            eq(orderEmails.status, 'pending'),
            sql`(${orderEmails.nextAttemptAt} is null or ${orderEmails.nextAttemptAt} <= now())`,
          ),
        )
        .for('update', { skipLocked: true });

      if (!row) {
        return { outcome: 'skipped' };
      }

      return this.processLockedRow(tx, row, finalAttempt);
    });
  }

  private async processLockedRow(
    tx: DatabaseTransaction,
    row: OrderEmailRow,
    finalAttempt: boolean,
  ): Promise<ProcessedOrderEmail> {
    if (row.status === 'sent' || row.status === 'failed') {
      return { outcome: 'skipped', status: row.status };
    }

    try {
      this.emailService.send({
        to: row.recipientEmail,
        subject: row.subject,
        body: row.body,
      });
    } catch (error) {
      return this.recordFailure(tx, row, error, finalAttempt);
    }

    await tx
      .update(orderEmails)
      .set({
        status: 'sent',
        sentAt: sql`now()`,
        lastError: null,
        nextAttemptAt: null,
      })
      .where(eq(orderEmails.id, row.id));

    return { outcome: 'sent' };
  }

  private async recordFailure(
    tx: DatabaseTransaction,
    row: OrderEmailRow,
    error: unknown,
    finalAttempt: boolean,
  ): Promise<ProcessedOrderEmail> {
    const attempts = row.attempts + 1;
    const message = (
      error instanceof Error ? error.message : String(error)
    ).slice(0, 2_000);

    if (error instanceof PermanentEmailError) {
      await tx
        .update(orderEmails)
        .set({
          status: 'failed',
          attempts,
          lastError: message,
          nextAttemptAt: null,
        })
        .where(eq(orderEmails.id, row.id));

      return { outcome: 'permanent', attempts, error: message };
    }

    // Unknown failures are treated as transient: a transport problem must never
    // silently drop a notification.
    await tx
      .update(orderEmails)
      .set({
        status: 'pending',
        attempts,
        lastError: message,
        nextAttemptAt: sql`now() + (${this.backoffMs}::numeric * interval '1 millisecond')`,
      })
      .where(eq(orderEmails.id, row.id));

    if (finalAttempt) {
      this.logger.warn(
        `Confirmation email for order ${row.orderId} exhausted its BullMQ attempts; leaving it pending for reconciliation`,
      );
    }

    return {
      outcome: 'transient',
      attempts,
      error: message,
      finalAttempt,
    };
  }
}
