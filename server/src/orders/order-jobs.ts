import { Injectable } from '@nestjs/common';

/**
 * Injection token for the order jobs port. Order services must depend on this
 * interface, never on BullMQ queues directly.
 */
export const ORDER_JOBS = Symbol('ORDER_JOBS');

export type OrderJobState =
  'missing' | 'waiting' | 'delayed' | 'active' | 'completed' | 'failed';

export interface OrderJobs {
  /** Initial scheduling after placement; duration comes from the database. */
  scheduleExpiry(orderId: string, remainingMs: number): Promise<void>;
  /** Re-add an expiry job only if it is missing or finished. */
  ensureExpiryJob(orderId: string, remainingMs: number): Promise<void>;
  /** Enqueue a confirmation email (deduplicated by job ID). */
  enqueueConfirmation(orderId: string): Promise<void>;
  /** Re-add a confirmation job, removing a failed one with the same ID first. */
  ensureConfirmationJob(orderId: string): Promise<void>;
  /** Inspect both queues for reconciliation. */
  getExpiryJobState(orderId: string): Promise<OrderJobState>;
  getConfirmationJobState(orderId: string): Promise<OrderJobState>;
}

/**
 * Used while background jobs are not configured yet (and, later, when
 * `BACKGROUND_JOBS_ENABLED=false`). Scheduling is a no-op and inspection
 * reports `'missing'`; deliveries fall back to the database sweep.
 */
@Injectable()
export class NoopOrderJobs implements OrderJobs {
  scheduleExpiry(): Promise<void> {
    return Promise.resolve();
  }

  ensureExpiryJob(): Promise<void> {
    return Promise.resolve();
  }

  enqueueConfirmation(): Promise<void> {
    return Promise.resolve();
  }

  ensureConfirmationJob(): Promise<void> {
    return Promise.resolve();
  }

  getExpiryJobState(): Promise<OrderJobState> {
    return Promise.resolve('missing');
  }

  getConfirmationJobState(): Promise<OrderJobState> {
    return Promise.resolve('missing');
  }
}
