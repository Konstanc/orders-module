import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq, sql } from 'drizzle-orm';
import { type Database, DRIZZLE } from '../db/database.module.js';
import { orderEmails, orders } from '../db/schema.js';
import {
  readOrderBackgroundConfig,
  type OrderBackgroundConfig,
} from './order-background.config.js';
import { repairMissingConfirmationOutbox } from './order-confirmation-outbox.js';
import { OrderEmailProcessor } from './order-email.processor.js';
import { ORDER_JOBS, type OrderJobs } from './order-jobs.js';

const MAX_EXPIRY_ROUNDS = 100;

/**
 * Database-backed reconciliation sweep. It is the primary guarantee that
 * overdue orders expire and confirmation emails are eventually delivered, and
 * it is independent of Redis and BullMQ.
 */
@Injectable()
export class OrderReconciliationService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(OrderReconciliationService.name);
  private readonly config: OrderBackgroundConfig;
  private timer?: ReturnType<typeof setInterval>;
  private inFlight?: Promise<void>;

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly emailProcessor: OrderEmailProcessor,
    @Inject(ORDER_JOBS) private readonly orderJobs: OrderJobs,
    configService: ConfigService,
  ) {
    this.config = readOrderBackgroundConfig(configService);
  }

  onApplicationBootstrap(): void {
    if (!this.config.reconciliationEnabled) {
      return;
    }

    this.timer = setInterval(() => {
      void this.runSweep().catch((error: unknown) => {
        this.logger.error(
          'Order reconciliation sweep failed',
          error instanceof Error ? error.stack : String(error),
        );
      });
    }, this.config.reconciliationIntervalMs);

    // Do not keep a CLI process (or a test runner) alive just for the sweep.
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  /** Runs one full sweep. Concurrent interval ticks share the same run. */
  runSweep(): Promise<void> {
    if (this.inFlight) {
      return this.inFlight;
    }

    this.inFlight = this.sweepOnce().finally(() => {
      this.inFlight = undefined;
    });

    return this.inFlight;
  }

  private async sweepOnce(): Promise<void> {
    const expired = await this.expireOverdueOrders();

    // A single broken confirmation row must not stop email delivery or the
    // BullMQ checks below; the next sweep retries the repair.
    let repaired = 0;

    try {
      repaired = await repairMissingConfirmationOutbox(this.db, {
        windowHours: this.config.confirmationRepairWindowHours,
        batchSize: this.config.reconciliationBatchSize,
      });
    } catch (error) {
      this.logger.error(
        'Confirmation outbox repair failed; the next sweep will retry',
        error instanceof Error ? error.stack : String(error),
      );
    }

    let emails = 0;

    if (this.config.jobsEnabled) {
      // Keep this separate: a Redis outage must not prevent the expiry update
      // or the repair above from running.
      try {
        await this.ensureExpiryJobs();
        emails = await this.reenqueueDueEmails();
      } catch (error) {
        this.logger.error(
          'BullMQ reconciliation failed; outbox rows stay pending',
          error instanceof Error ? error.stack : String(error),
        );
      }
    } else {
      emails = await this.sendDueEmailsDirectly();
    }

    this.logger.log(
      `[jobs] Expired ${expired} overdue order${plural(expired)}; repaired ${repaired} confirmation${plural(repaired)}; ${
        this.config.jobsEnabled ? 're-enqueued' : 'sent'
      } ${emails} confirmation email${plural(emails)} (${
        this.config.jobsEnabled ? 'BullMQ' : 'direct'
      })`,
    );
  }

  private async expireOverdueOrders(): Promise<number> {
    const batchSize = this.config.reconciliationBatchSize;
    let total = 0;

    for (let round = 0; round < MAX_EXPIRY_ROUNDS; round += 1) {
      const result = await this.db.execute(sql`
        with due as (
          select id
          from orders
          where status = 'awaiting_payment'
            and expires_at <= now()
          order by expires_at
          limit ${batchSize}
          for update skip locked
        )
        update orders as o
        set status = 'expired',
            payment_status = 'expired',
            updated_at = now()
        from due
        where o.id = due.id
        returning o.id
      `);

      const updated = result.rows.length;
      total += updated;

      if (updated < batchSize) {
        break;
      }
    }

    return total;
  }

  private async sendDueEmailsDirectly(): Promise<number> {
    const due = await this.loadDueOutboxRows();
    let sent = 0;

    for (const row of due) {
      try {
        const result = await this.emailProcessor.processDueById(row.id);

        if (result.outcome === 'sent') {
          sent += 1;
        } else if (result.outcome === 'permanent') {
          this.logger.error(
            `Confirmation email for order ${row.orderId} failed permanently: ${result.error}`,
          );
        } else if (result.outcome === 'transient') {
          this.logger.warn(
            `Confirmation email for order ${row.orderId} failed transiently (attempt ${result.attempts}); it stays pending: ${result.error}`,
          );
        }
      } catch (error) {
        this.logger.error(
          `Direct confirmation email delivery failed for order ${row.orderId}; it stays pending`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }

    return sent;
  }

  private async reenqueueDueEmails(): Promise<number> {
    const due = await this.loadDueOutboxRows();
    let reenqueued = 0;

    for (const row of due) {
      const state = await this.orderJobs.getConfirmationJobState(row.orderId);

      if (state === 'active' || state === 'waiting' || state === 'delayed') {
        continue;
      }

      await this.orderJobs.ensureConfirmationJob(row.orderId);
      reenqueued += 1;
    }

    return reenqueued;
  }

  private async ensureExpiryJobs(): Promise<void> {
    const pending = await this.db
      .select({
        id: orders.id,
        expiresInMs: sql<string>`extract(epoch from (${orders.expiresAt} - now())) * 1000`,
      })
      .from(orders)
      .where(
        and(
          eq(orders.status, 'awaiting_payment'),
          sql`${orders.expiresAt} > now()`,
        ),
      )
      .orderBy(orders.expiresAt)
      .limit(this.config.reconciliationBatchSize);

    for (const row of pending) {
      await this.orderJobs.ensureExpiryJob(
        row.id,
        Math.max(0, Number(row.expiresInMs)),
      );
    }
  }

  private loadDueOutboxRows(): Promise<{ id: string; orderId: string }[]> {
    return this.db
      .select({ id: orderEmails.id, orderId: orderEmails.orderId })
      .from(orderEmails)
      .where(
        and(
          eq(orderEmails.status, 'pending'),
          sql`(${orderEmails.nextAttemptAt} is null or ${orderEmails.nextAttemptAt} <= now())`,
        ),
      )
      .orderBy(sql`${orderEmails.nextAttemptAt} asc nulls first`)
      .limit(this.config.outboxBatchSize);
  }
}

function plural(count: number): string {
  return count === 1 ? '' : 's';
}
