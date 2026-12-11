import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { DelayedError, UnrecoverableError, type Job } from 'bullmq';
import { OrderEmailProcessor } from './order-email.processor.js';
import { ORDER_EMAIL_QUEUE, ORDER_EXPIRY_QUEUE } from './order-jobs.js';
import { OrderTransitionsService } from './order-transitions.service.js';
import { TransientEmailError } from './simulated-email.service.js';

type OrderJobData = { orderId: string };

@Processor(ORDER_EXPIRY_QUEUE)
export class OrderExpiryWorker extends WorkerHost {
  private readonly logger = new Logger(OrderExpiryWorker.name);

  constructor(private readonly transitions: OrderTransitionsService) {
    super();
  }

  async process(job: Job<OrderJobData>, token?: string): Promise<void> {
    const result = await this.transitions.expireOrder(job.data.orderId);

    if (result.outcome !== 'noop' || result.remainingMs === undefined) {
      return;
    }

    // Early fire: reschedule the active job in place with a relative delay
    // derived from database timestamps. Never re-add the same job ID while the
    // job is active, and never pass an absolute database timestamp.
    try {
      await job.moveToDelayed(
        Date.now() + Math.max(result.remainingMs, 1_000),
        token,
      );
    } catch (error) {
      this.logger.error(
        `Could not reschedule early expiry job for order ${job.data.orderId}; the sweep will expire it`,
        error instanceof Error ? error.stack : String(error),
      );
      return;
    }

    throw new DelayedError();
  }

  @OnWorkerEvent('error')
  onWorkerError(error: Error): void {
    this.logger.error('Order expiry worker error', error.stack);
  }
}

@Processor(ORDER_EMAIL_QUEUE)
export class OrderEmailWorker extends WorkerHost {
  private readonly logger = new Logger(OrderEmailWorker.name);

  constructor(private readonly processor: OrderEmailProcessor) {
    super();
  }

  async process(job: Job<OrderJobData>): Promise<void> {
    const finalAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    const result = await this.processor.processByOrderId(
      job.data.orderId,
      finalAttempt,
    );

    switch (result.outcome) {
      case 'sent':
      case 'skipped':
      case 'missing':
        return;
      case 'transient':
        throw new TransientEmailError(result.error);
      case 'permanent':
        throw new UnrecoverableError(result.error);
    }
  }

  @OnWorkerEvent('error')
  onWorkerError(error: Error): void {
    this.logger.error('Order email worker error', error.stack);
  }
}
