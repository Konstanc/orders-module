import { ConfigService } from '@nestjs/config';
import { eq, inArray, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import type { Database } from '../db/database.constants.js';
import * as schema from '../db/schema.js';
import { OrderEmailProcessor } from './order-email.processor.js';
import {
  NoopOrderJobs,
  type OrderJobs,
  type OrderJobState,
} from './order-jobs.js';
import { OrderReconciliationService } from './order-reconciliation.service.js';
import { OrderTransitionsService } from './order-transitions.service.js';
import { SimulatedEmailService } from './simulated-email.service.js';

const databaseUrl = process.env.ORDERS_TEST_DATABASE_URL;

const migrationsFolder = fileURLToPath(
  new URL('../../drizzle', import.meta.url),
);

type TestOrder = typeof schema.orders.$inferSelect;
type TestOrderEmail = typeof schema.orderEmails.$inferSelect;

describe.skipIf(!databaseUrl)('OrderReconciliationService (Postgres)', () => {
  let pool: Pool;
  let db: Database;
  let customerId: string;
  const createdOrderIds: string[] = [];

  beforeAll(async () => {
    pool = new Pool({ connectionString: databaseUrl });
    db = drizzle(pool, { schema });
    await migrate(db, { migrationsFolder });

    const [customer] = await db
      .insert(schema.customers)
      .values({
        name: 'Reconciliation Test',
        email: `reconciliation-test-${Date.now()}@example.com`,
        deliveryCountry: 'GB',
        orderCurrency: 'GBP',
      })
      .returning({ id: schema.customers.id });
    customerId = customer.id;
  });

  afterAll(async () => {
    if (createdOrderIds.length > 0) {
      await db
        .delete(schema.orders)
        .where(inArray(schema.orders.id, createdOrderIds));
    }
    if (customerId) {
      await db
        .delete(schema.customers)
        .where(eq(schema.customers.id, customerId));
    }
    await pool?.end();
  });

  function config(overrides: Record<string, string> = {}): ConfigService {
    return new ConfigService({
      BACKGROUND_JOBS_ENABLED: 'false',
      ORDER_RECONCILIATION_ENABLED: 'false',
      ORDER_RECONCILIATION_INTERVAL_MS: '30000',
      ORDER_RECONCILIATION_BATCH_SIZE: '100',
      ORDER_CONFIRMATION_REPAIR_WINDOW_HOURS: '24',
      ORDER_OUTBOX_BATCH_SIZE: '100',
      ORDER_EMAIL_MAX_ATTEMPTS: '5',
      ORDER_EMAIL_BACKOFF_MS: '5000',
      EMAIL_SIMULATION_FAILURE_RATE: '0',
      EMAIL_SIMULATION_PERMANENT_FAILURE_RATE: '0',
      ...overrides,
    });
  }

  function reconciliation(
    configOverrides: Record<string, string> = {},
  ): OrderReconciliationService {
    const configService = config(configOverrides);
    const emailService = new SimulatedEmailService(configService);
    const processor = new OrderEmailProcessor(db, emailService, configService);

    return new OrderReconciliationService(
      db,
      processor,
      new NoopOrderJobs(),
      configService,
    );
  }

  async function insertOrder(
    overrides: Partial<typeof schema.orders.$inferInsert> = {},
  ): Promise<TestOrder> {
    const [row] = await db
      .insert(schema.orders)
      .values({
        customerId,
        status: 'awaiting_payment',
        paymentStatus: 'pending',
        deliveryCountry: 'GB',
        currency: 'GBP',
        subtotalMinor: 1_000,
        discountMinor: 0,
        vatMinor: 200,
        totalMinor: 1_200,
        vatRatePercent: 20,
        expiresAt: sql`now() + interval '10 minutes'`,
        ...overrides,
      })
      .returning();

    createdOrderIds.push(row.id);
    return row;
  }

  async function insertEmail(
    orderId: string,
    overrides: Partial<typeof schema.orderEmails.$inferInsert> = {},
  ): Promise<TestOrderEmail> {
    const [row] = await db
      .insert(schema.orderEmails)
      .values({
        orderId,
        type: 'order_confirmation',
        recipientEmail: 'customer@example.com',
        subject: `Order ${orderId} confirmed`,
        body: `Order ${orderId} confirmed`,
        ...overrides,
      })
      .returning();

    return row;
  }

  async function readOrder(id: string): Promise<TestOrder> {
    const [row] = await db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, id));
    return row;
  }

  async function readEmail(
    orderId: string,
  ): Promise<TestOrderEmail | undefined> {
    const [row] = await db
      .select()
      .from(schema.orderEmails)
      .where(eq(schema.orderEmails.orderId, orderId))
      .limit(1);
    return row;
  }

  it('expires overdue orders and leaves paid orders alone', async () => {
    const overdue = await insertOrder({
      expiresAt: sql`now() - interval '1 minute'` as unknown as Date,
    });
    const paid = await insertOrder({
      status: 'confirmed',
      paymentStatus: 'paid',
      paidAt: sql`now()` as unknown as Date,
    });

    await reconciliation().runSweep();

    expect((await readOrder(overdue.id)).status).toBe('expired');
    expect((await readOrder(overdue.id)).paymentStatus).toBe('expired');
    expect((await readOrder(paid.id)).status).toBe('confirmed');
    expect((await readOrder(paid.id)).paymentStatus).toBe('paid');
  });

  it('repairs a missing confirmation and sends due rows directly', async () => {
    const paid = await insertOrder({
      status: 'confirmed',
      paymentStatus: 'paid',
      paidAt: sql`now()` as unknown as Date,
    });

    expect(await readEmail(paid.id)).toBeUndefined();

    await reconciliation().runSweep();

    const repaired = await readEmail(paid.id);
    expect(repaired).toBeDefined();
    expect(repaired?.status).toBe('sent');
    expect(repaired?.sentAt).toBeInstanceOf(Date);
    expect(repaired?.body).toContain(paid.id);
  });

  it('records direct delivery of an existing pending outbox row', async () => {
    const order = await insertOrder();
    const pending = await insertEmail(order.id);

    await reconciliation().runSweep();

    const delivered = await readEmail(order.id);
    expect(delivered?.id).toBe(pending.id);
    expect(delivered?.status).toBe('sent');
    expect(delivered?.attempts).toBe(0);
    expect(delivered?.lastError).toBeNull();
    expect(delivered?.nextAttemptAt).toBeNull();
  });

  it('delivers the confirmation produced by a successful payment', async () => {
    const order = await insertOrder();
    const transitions = new OrderTransitionsService(db, new NoopOrderJobs());

    await expect(
      transitions.simulatePayment(order.id, 'success'),
    ).resolves.toEqual({ outcome: 'paid' });
    expect((await readEmail(order.id))?.status).toBe('pending');

    await reconciliation().runSweep();

    const delivered = await readEmail(order.id);
    expect(delivered?.status).toBe('sent');
    expect(delivered?.sentAt).toBeInstanceOf(Date);
  });

  it('skips outbox rows that are already sent', async () => {
    const order = await insertOrder();
    await insertEmail(order.id, {
      status: 'sent',
      sentAt: sql`now()` as unknown as Date,
    });
    const configService = config();
    const processor = new OrderEmailProcessor(
      db,
      new SimulatedEmailService(configService),
      configService,
    );

    await expect(processor.processByOrderId(order.id, false)).resolves.toEqual({
      outcome: 'skipped',
      status: 'sent',
    });
  });

  it('re-enqueues due rows instead of sending when BullMQ is enabled', async () => {
    const order = await insertOrder();
    const pending = await insertEmail(order.id);
    const ensureConfirmationJob = vi.fn(async () => {});
    const ensureExpiryJob = vi.fn(async () => {});
    const jobs: OrderJobs = {
      scheduleExpiry: vi.fn(async () => {}),
      ensureExpiryJob,
      enqueueConfirmation: vi.fn(async () => {}),
      ensureConfirmationJob,
      getExpiryJobState: vi.fn(
        async (): Promise<OrderJobState> => 'missing',
      ),
      getConfirmationJobState: vi.fn(
        async (): Promise<OrderJobState> => 'missing',
      ),
    };
    const configService = config({ BACKGROUND_JOBS_ENABLED: 'true' });
    const processor = new OrderEmailProcessor(
      db,
      new SimulatedEmailService(configService),
      configService,
    );

    await new OrderReconciliationService(
      db,
      processor,
      jobs,
      configService,
    ).runSweep();

    expect(ensureExpiryJob).toHaveBeenCalledWith(order.id, expect.any(Number));
    expect(ensureConfirmationJob).toHaveBeenCalledWith(order.id);

    const stored = await readEmail(order.id);
    expect(stored?.id).toBe(pending.id);
    expect(stored?.status).toBe('pending');
  });

  it('keeps transient failures pending and marks permanent failures failed', async () => {
    const transientOrder = await insertOrder();
    const transient = await insertEmail(transientOrder.id);

    const permanentOrder = await insertOrder();
    const permanent = await insertEmail(permanentOrder.id, {
      recipientEmail: 'bounce+permanent-failure@example.com',
    });

    await reconciliation({ EMAIL_SIMULATION_FAILURE_RATE: '1' }).runSweep();

    const retry = await readEmail(transientOrder.id);
    expect(retry?.id).toBe(transient.id);
    expect(retry?.status).toBe('pending');
    expect(retry?.attempts).toBe(1);
    expect(retry?.nextAttemptAt).toBeInstanceOf(Date);
    expect(retry?.lastError).toContain('transient');

    const failed = await readEmail(permanentOrder.id);
    expect(failed?.id).toBe(permanent.id);
    expect(failed?.status).toBe('failed');
    expect(failed?.attempts).toBe(1);
    expect(failed?.nextAttemptAt).toBeNull();
    expect(failed?.lastError).toContain('permanent');
  });
});
