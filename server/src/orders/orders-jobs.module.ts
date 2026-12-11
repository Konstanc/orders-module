import { BullModule } from '@nestjs/bullmq';
import { Logger, Module, type DynamicModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { parseBooleanFlag } from './order-background.config.js';
import {
  BullOrderJobs,
  DEFAULT_REDIS_URL,
  isValidRedisUrl,
  parseRedisConnection,
  ShutdownBoundedWorker,
} from './order-jobs.bullmq.js';
import {
  NoopOrderJobs,
  ORDER_EMAIL_QUEUE,
  ORDER_EXPIRY_QUEUE,
  ORDER_JOBS,
} from './order-jobs.js';
import { OrderEmailWorker, OrderExpiryWorker } from './order-jobs.workers.js';
import { OrdersModule } from './orders.module.js';

const logger = new Logger('OrdersJobsModule');

/**
 * Entry point for the orders feature. It owns the `OrderJobs` port and imports
 * `OrdersModule` (orders services, reconciliation, controllers) so callers must
 * import this module rather than `OrdersModule` directly: `OrdersModule` alone
 * does not provide `ORDER_JOBS`.
 *
 * When `BACKGROUND_JOBS_ENABLED=false`, the BullMQ modules are not imported at
 * all: no queue providers are constructed, no workers run, and no Redis
 * connection is opened. `register` waits for `@nestjs/config` to finish loading
 * `.env` before reading the flag.
 */
@Module({})
export class OrdersJobsModule {
  static async register(): Promise<DynamicModule> {
    await ConfigModule.envVariablesLoaded;

    if (!parseBooleanFlag(process.env.BACKGROUND_JOBS_ENABLED, true)) {
      return {
        global: true,
        module: OrdersJobsModule,
        imports: [OrdersModule],
        providers: [
          NoopOrderJobs,
          { provide: ORDER_JOBS, useExisting: NoopOrderJobs },
        ],
        exports: [ORDER_JOBS],
      };
    }

    const redisUrl = process.env.REDIS_URL ?? DEFAULT_REDIS_URL;

    if (!isValidRedisUrl(redisUrl)) {
      logger.warn(`Invalid REDIS_URL; falling back to ${DEFAULT_REDIS_URL}`);
    }

    // Workers must not hang graceful shutdown when Redis is unreachable.
    BullModule.workerClass = ShutdownBoundedWorker;

    return {
      global: true,
      module: OrdersJobsModule,
      imports: [
        BullModule.forRoot({
          connection: parseRedisConnection(redisUrl),
        }),
        BullModule.registerQueue(
          { name: ORDER_EXPIRY_QUEUE, forceDisconnectOnShutdown: true },
          { name: ORDER_EMAIL_QUEUE, forceDisconnectOnShutdown: true },
        ),
        OrdersModule,
      ],
      providers: [
        BullOrderJobs,
        OrderExpiryWorker,
        OrderEmailWorker,
        { provide: ORDER_JOBS, useExisting: BullOrderJobs },
      ],
      exports: [ORDER_JOBS],
    };
  }
}
