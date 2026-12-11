import { ConfigModule } from '@nestjs/config';
import {
  confirmationJobId,
  expiryJobId,
  NoopOrderJobs,
  ORDER_JOBS,
} from './order-jobs.js';
import { parseRedisConnection } from './order-jobs.bullmq.js';
import { OrdersJobsModule } from './orders-jobs.module.js';
import { OrdersModule } from './orders.module.js';

describe('order jobs wiring', () => {
  it('builds colon-free job IDs', () => {
    const orderId = '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e01';

    expect(expiryJobId(orderId)).toBe(`expiry-${orderId}`);
    expect(confirmationJobId(orderId)).toBe(`confirmation-${orderId}`);
    expect(expiryJobId(orderId)).not.toContain(':');
    expect(confirmationJobId(orderId)).not.toContain(':');
  });

  it('parses a Redis URL into fail-fast connection options', () => {
    const connection = parseRedisConnection(
      'redis://:secret@redis.example.com:6380/2',
    );

    expect(connection).toMatchObject({
      host: 'redis.example.com',
      port: 6380,
      password: 'secret',
      db: 2,
      enableOfflineQueue: false,
    });
  });

  it('falls back to the local default for an invalid Redis URL', () => {
    expect(parseRedisConnection('not a url')).toMatchObject({
      host: 'localhost',
      port: 6379,
    });
  });

  it('uses the no-op port and imports no BullMQ modules when disabled', async () => {
    const previous = process.env.BACKGROUND_JOBS_ENABLED;
    process.env.BACKGROUND_JOBS_ENABLED = 'false';

    try {
      // Resolves ConfigModule.envVariablesLoaded, which register() awaits.
      await ConfigModule.forRoot({ ignoreEnvFile: true });

      const module = await OrdersJobsModule.register();

      // Orders services are wired here; no BullMQ dynamic modules are imported.
      expect(module.imports).toEqual([OrdersModule]);
      expect(module.providers).toContain(NoopOrderJobs);
      expect(module.providers).toContainEqual({
        provide: ORDER_JOBS,
        useExisting: NoopOrderJobs,
      });
    } finally {
      if (previous === undefined) {
        delete process.env.BACKGROUND_JOBS_ENABLED;
      } else {
        process.env.BACKGROUND_JOBS_ENABLED = previous;
      }
    }
  });
});
