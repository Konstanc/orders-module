import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type Job, type Queue, type RedisOptions, Worker } from 'bullmq';
import { readOrderBackgroundConfig } from './order-background.config.js';
import {
  confirmationJobId,
  expiryJobId,
  ORDER_EMAIL_QUEUE,
  ORDER_EXPIRY_QUEUE,
  type OrderJobs,
  type OrderJobState,
} from './order-jobs.js';

const EXPIRY_ATTEMPTS = 3;
const EXPIRY_BACKOFF_MS = 5_000;
/** Redis is an optimization; no request or sweep may wait on it forever. */
const JOB_OPERATION_TIMEOUT_MS = 2_000;
/** Bounds graceful shutdown when Redis is unreachable. */
const WORKER_SHUTDOWN_TIMEOUT_MS = 5_000;

export const DEFAULT_REDIS_URL = 'redis://localhost:6379';

export function isValidRedisUrl(value: string): boolean {
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Builds ioredis options from `REDIS_URL` with fail-fast producer settings. An
 * unparseable URL falls back to the local default instead of crashing boot;
 * `OrdersJobsModule` logs the fallback.
 */
export function parseRedisConnection(redisUrl: string): RedisOptions {
  const url = new URL(isValidRedisUrl(redisUrl) ? redisUrl : DEFAULT_REDIS_URL);
  const path = url.pathname.replace(/^\//, '');
  const db = path === '' ? undefined : Number(path);

  return {
    host: url.hostname,
    port: url.port === '' ? 6379 : Number(url.port),
    username:
      url.username === '' ? undefined : decodeURIComponent(url.username),
    password:
      url.password === '' ? undefined : decodeURIComponent(url.password),
    db: Number.isInteger(db) ? db : undefined,
    tls: url.protocol === 'rediss:' ? {} : undefined,
    // A down Redis must reject fire-and-forget enqueues instead of buffering
    // them indefinitely. BullMQ overrides this to null for blocking workers.
    enableOfflineQueue: false,
    maxRetriesPerRequest: null,
    connectTimeout: 5_000,
    retryStrategy: (times: number) => Math.min(times * 500, 5_000),
  };
}

@Injectable()
export class BullOrderJobs implements OrderJobs {
  private readonly logger = new Logger(BullOrderJobs.name);
  private readonly emailMaxAttempts: number;
  private readonly emailBackoffMs: number;

  constructor(
    @InjectQueue(ORDER_EXPIRY_QUEUE) private readonly expiryQueue: Queue,
    @InjectQueue(ORDER_EMAIL_QUEUE) private readonly emailQueue: Queue,
    configService: ConfigService,
  ) {
    const config = readOrderBackgroundConfig(configService);
    this.emailMaxAttempts = config.emailMaxAttempts;
    this.emailBackoffMs = config.emailBackoffMs;

    // A queue error must be logged, not emitted unhandled: the HTTP server and
    // the database sweep keep running when Redis is unavailable.
    this.expiryQueue.on('error', (error: Error) => {
      this.logger.error('Order expiry queue error', error.stack);
    });
    this.emailQueue.on('error', (error: Error) => {
      this.logger.error('Order email queue error', error.stack);
    });
  }

  async scheduleExpiry(orderId: string, remainingMs: number): Promise<void> {
    await this.addExpiryJob(orderId, remainingMs);
  }

  async ensureExpiryJob(orderId: string, remainingMs: number): Promise<void> {
    const state = await this.getExpiryJobState(orderId);

    if (state === 'active' || state === 'waiting' || state === 'delayed') {
      return;
    }

    if (state === 'completed' || state === 'failed') {
      await this.removeFinishedJob(this.expiryQueue, expiryJobId(orderId));
    }

    await this.addExpiryJob(orderId, remainingMs);
  }

  async enqueueConfirmation(orderId: string): Promise<void> {
    await this.addConfirmationJob(orderId);
  }

  async ensureConfirmationJob(orderId: string): Promise<void> {
    const state = await this.getConfirmationJobState(orderId);

    if (state === 'active' || state === 'waiting' || state === 'delayed') {
      return;
    }

    if (state === 'completed' || state === 'failed') {
      await this.removeFinishedJob(this.emailQueue, confirmationJobId(orderId));
    }

    await this.addConfirmationJob(orderId);
  }

  getExpiryJobState(orderId: string): Promise<OrderJobState> {
    return this.getJobState(this.expiryQueue, expiryJobId(orderId));
  }

  getConfirmationJobState(orderId: string): Promise<OrderJobState> {
    return this.getJobState(this.emailQueue, confirmationJobId(orderId));
  }

  private async addExpiryJob(
    orderId: string,
    remainingMs: number,
  ): Promise<void> {
    await this.execute(this.expiryQueue, () =>
      this.expiryQueue.add(
        'expire-order',
        { orderId },
        {
          jobId: expiryJobId(orderId),
          delay: Math.max(0, remainingMs),
          attempts: EXPIRY_ATTEMPTS,
          backoff: { type: 'exponential', delay: EXPIRY_BACKOFF_MS },
          removeOnComplete: true,
          removeOnFail: true,
        },
      ),
    );
  }

  private async addConfirmationJob(orderId: string): Promise<void> {
    await this.execute(this.emailQueue, () =>
      this.emailQueue.add(
        'send-confirmation',
        { orderId },
        {
          jobId: confirmationJobId(orderId),
          attempts: this.emailMaxAttempts,
          backoff: { type: 'exponential', delay: this.emailBackoffMs },
          removeOnComplete: true,
          removeOnFail: false,
        },
      ),
    );
  }

  private async getJobState(
    queue: Queue,
    jobId: string,
  ): Promise<OrderJobState> {
    const job = await this.execute(queue, () => queue.getJob(jobId));

    if (!job) {
      return 'missing';
    }

    return toOrderJobState(await this.execute(queue, () => job.getState()));
  }

  private async removeFinishedJob(queue: Queue, jobId: string): Promise<void> {
    const job: Job | undefined = await this.execute(queue, () =>
      queue.getJob(jobId),
    );

    if (!job) {
      return;
    }

    const state = await this.execute(queue, () => job.getState());

    if (state === 'completed' || state === 'failed') {
      await this.execute(queue, () => job.remove());
    }
  }

  /**
   * Bounds every Redis interaction. At boot with Redis down BullMQ's readiness
   * promise never resolves; this keeps the sweep, and therefore expiry and email
   * delivery, moving instead of blocking the next interval.
   */
  private async execute<T>(
    queue: Queue,
    operation: () => Promise<T>,
  ): Promise<T> {
    await withTimeout(
      queue.waitUntilReady(),
      'Order job queue is not connected',
    );

    return withTimeout(operation(), 'Order job queue operation timed out');
  }
}

/**
 * BullMQ's `Worker#close()` waits for its Redis connections, so shutdown never
 * completes while Redis is unreachable. Bound that wait and force-disconnect;
 * the database sweep is the source of truth, so dropping in-flight jobs is
 * safe. Registered through the public `BullModule.workerClass` extension point.
 */
export class ShutdownBoundedWorker extends Worker {
  private readonly logger = new Logger(ShutdownBoundedWorker.name);

  override async close(force = false): Promise<void> {
    try {
      await withTimeout(
        super.close(force),
        'Order worker shutdown timed out',
        WORKER_SHUTDOWN_TIMEOUT_MS,
      );
    } catch (error) {
      this.logger.warn(
        `Worker ${this.name} did not close within ${WORKER_SHUTDOWN_TIMEOUT_MS}ms; forcing disconnect`,
        error instanceof Error ? error.message : String(error),
      );

      // Do not await: the connection is already unreachable, and a bounded
      // shutdown must not wait on another Redis round-trip.
      void this.disconnect().catch(() => {});
    }
  }
}

function withTimeout<T>(
  promise: Promise<T>,
  message: string,
  timeoutMs = JOB_OPERATION_TIMEOUT_MS,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    timer.unref?.();
  });

  return Promise.race([promise, timeout]).finally(() => {
    if (timer) {
      clearTimeout(timer);
    }
  });
}

function toOrderJobState(state: string): OrderJobState {
  switch (state) {
    case 'active':
    case 'completed':
    case 'delayed':
    case 'failed':
    case 'waiting':
      return state;
    case 'paused':
    case 'waiting-children':
      return 'waiting';
    default:
      return 'missing';
  }
}
