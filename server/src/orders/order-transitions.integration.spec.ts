import { and, eq, inArray, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import type { Database } from '../db/database.constants.js';
import * as schema from '../db/schema.js';
import { NoopOrderJobs, type OrderJobs } from './order-jobs.js';
import { OrderTransitionsService } from './order-transitions.service.js';

const databaseUrl = process.env.ORDERS_TEST_DATABASE_URL;

const migrationsFolder = fileURLToPath(
  new URL('../../drizzle', import.meta.url),
);

type TestOrder = typeof schema.orders.$inferSelect;
type TestOrderEmail = typeof schema.orderEmails.$inferSelect;

describe.skipIf(!databaseUrl)('OrderTransitionsService (Postgres)', () => {
  let pool: Pool;
  let db: Database;
  let service: OrderTransitionsService;
  let customerId: string;
  const createdIds: string[] = [];

  beforeAll(async () => {
    pool = new Pool({ connectionString: databaseUrl });
    db = drizzle(pool, { schema });
    await migrate(db, { migrationsFolder });

    const [customer] = await db
      .insert(schema.customers)
      .values({
        name: 'Order Transition Test',
        email: `order-transition-test-${Date.now()}@example.com`,
        deliveryCountry: 'GB',
        orderCurrency: 'GBP',
      })
      .returning({ id: schema.customers.id });
    customerId = customer.id;

    service = new OrderTransitionsService(db, new NoopOrderJobs());
  });

  afterAll(async () => {
    if (createdIds.length > 0) {
      await db
        .delete(schema.orders)
        .where(inArray(schema.orders.id, createdIds));
    }
    if (customerId) {
      await db
        .delete(schema.customers)
        .where(eq(schema.customers.id, customerId));
    }
    await pool?.end();
  });

  async function databaseNow(): Promise<Date> {
    const [row] = await db
      .select({ now: sql<string>`now()` })
      .from(schema.customers)
      .limit(1);
    return new Date(row.now);
  }

  async function overdueExpiry(): Promise<Date> {
    return new Date((await databaseNow()).getTime() - 60_000);
  }

  async function insertOrder(
    overrides: Partial<typeof schema.orders.$inferInsert> = {},
  ): Promise<TestOrder> {
    const now = await databaseNow();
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
        expiresAt: new Date(now.getTime() + 10 * 60_000),
        ...overrides,
      })
      .returning();

    createdIds.push(row.id);
    return row;
  }

  async function readOrder(id: string): Promise<TestOrder> {
    const [row] = await db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, id));
    return row;
  }

  async function readConfirmation(
    orderId: string,
  ): Promise<TestOrderEmail | undefined> {
    const [row] = await db
      .select()
      .from(schema.orderEmails)
      .where(
        and(
          eq(schema.orderEmails.orderId, orderId),
          eq(schema.orderEmails.type, 'order_confirmation'),
        ),
      )
      .limit(1);
    return row;
  }

  it('pays once, is idempotent, and rejects failure after payment', async () => {
    const order = await insertOrder();

    await expect(service.simulatePayment(order.id, 'success')).resolves.toEqual(
      { outcome: 'paid' },
    );

    const paid = await readOrder(order.id);
    expect(paid.status).toBe('confirmed');
    expect(paid.paymentStatus).toBe('paid');
    expect(paid.paidAt).toBeInstanceOf(Date);

    await expect(service.simulatePayment(order.id, 'success')).resolves.toEqual(
      { outcome: 'already_paid' },
    );
    await expect(service.simulatePayment(order.id, 'failure')).resolves.toEqual(
      { outcome: 'conflict', reason: 'already_paid' },
    );
  });

  it('writes one pending confirmation and does not duplicate it on retry', async () => {
    const order = await insertOrder();

    await service.simulatePayment(order.id, 'success');
    await service.simulatePayment(order.id, 'success');

    const confirmation = await readConfirmation(order.id);
    expect(confirmation).toBeDefined();
    expect(confirmation?.status).toBe('pending');
    expect(confirmation?.recipientEmail).toContain('@example.com');
    expect(confirmation?.subject).toContain(order.id);
    expect(confirmation?.body).toContain(order.id);
    expect(confirmation?.attempts).toBe(0);

    const rows = await db
      .select({ id: schema.orderEmails.id })
      .from(schema.orderEmails)
      .where(eq(schema.orderEmails.orderId, order.id));
    expect(rows).toHaveLength(1);
  });

  it('repairs a missing confirmation on idempotent payment success', async () => {
    const order = await insertOrder();
    await service.simulatePayment(order.id, 'success');

    await db
      .delete(schema.orderEmails)
      .where(eq(schema.orderEmails.orderId, order.id));
    expect(await readConfirmation(order.id)).toBeUndefined();

    await expect(service.simulatePayment(order.id, 'success')).resolves.toEqual(
      { outcome: 'already_paid' },
    );

    const repaired = await readConfirmation(order.id);
    expect(repaired?.status).toBe('pending');
  });

  it('enqueues pending confirmations only', async () => {
    const enqueueConfirmation = vi
      .fn<(orderId: string) => Promise<void>>()
      .mockResolvedValue(undefined);
    const jobs: OrderJobs = {
      scheduleExpiry: () => Promise.resolve(),
      ensureExpiryJob: () => Promise.resolve(),
      enqueueConfirmation,
      ensureConfirmationJob: () => Promise.resolve(),
      getExpiryJobState: () => Promise.resolve('missing'),
      getConfirmationJobState: () => Promise.resolve('missing'),
    };
    const watched = new OrderTransitionsService(db, jobs);

    const order = await insertOrder();
    await watched.simulatePayment(order.id, 'success');
    expect(enqueueConfirmation).toHaveBeenCalledWith(order.id);

    enqueueConfirmation.mockClear();
    await watched.simulatePayment(order.id, 'success');
    expect(enqueueConfirmation).toHaveBeenCalledWith(order.id);

    await db
      .update(schema.orderEmails)
      .set({ status: 'sent', sentAt: new Date() })
      .where(eq(schema.orderEmails.orderId, order.id));
    enqueueConfirmation.mockClear();

    await watched.simulatePayment(order.id, 'success');
    expect(enqueueConfirmation).not.toHaveBeenCalled();
  });

  it('fails and retries while the window is open', async () => {
    const order = await insertOrder();

    await expect(service.simulatePayment(order.id, 'failure')).resolves.toEqual(
      { outcome: 'failed' },
    );
    expect((await readOrder(order.id)).paymentStatus).toBe('failed');

    await expect(service.simulatePayment(order.id, 'success')).resolves.toEqual(
      { outcome: 'paid' },
    );
  });

  it('expires an overdue order instead of a payment transition', async () => {
    const overdue = await insertOrder({
      expiresAt: await overdueExpiry(),
    });

    await expect(
      service.simulatePayment(overdue.id, 'success'),
    ).resolves.toEqual({ outcome: 'expired' });

    const expiredSuccess = await readOrder(overdue.id);
    expect(expiredSuccess.status).toBe('expired');
    expect(expiredSuccess.paymentStatus).toBe('expired');

    const overdueFailure = await insertOrder({
      expiresAt: await overdueExpiry(),
    });

    await expect(
      service.simulatePayment(overdueFailure.id, 'failure'),
    ).resolves.toEqual({ outcome: 'expired' });
    expect((await readOrder(overdueFailure.id)).status).toBe('expired');
  });

  it('refunds the full amount once and only for paid orders', async () => {
    const paid = await insertOrder();
    await service.simulatePayment(paid.id, 'success');

    await expect(service.refund(paid.id)).resolves.toEqual({
      outcome: 'refunded',
    });

    const refunded = await readOrder(paid.id);
    expect(refunded.status).toBe('refunded');
    expect(refunded.paymentStatus).toBe('refunded');
    expect(refunded.refundAmountMinor).toBe(refunded.totalMinor);
    expect(refunded.refundedAt).toBeInstanceOf(Date);

    await expect(service.refund(paid.id)).resolves.toEqual({
      outcome: 'already_refunded',
    });

    const unpaid = await insertOrder();
    await expect(service.refund(unpaid.id)).resolves.toEqual({
      outcome: 'conflict',
      reason: 'not_payable',
    });
  });

  it('rejects payment on refunded and expired orders', async () => {
    const refunded = await insertOrder();
    await service.simulatePayment(refunded.id, 'success');
    await service.refund(refunded.id);

    await expect(
      service.simulatePayment(refunded.id, 'success'),
    ).resolves.toEqual({ outcome: 'conflict', reason: 'refunded' });
    await expect(
      service.simulatePayment(refunded.id, 'failure'),
    ).resolves.toEqual({ outcome: 'conflict', reason: 'refunded' });

    const expired = await insertOrder({
      expiresAt: await overdueExpiry(),
    });
    await service.expireOrder(expired.id);

    await expect(
      service.simulatePayment(expired.id, 'success'),
    ).resolves.toEqual({ outcome: 'conflict', reason: 'expired' });
    await expect(
      service.simulatePayment(expired.id, 'failure'),
    ).resolves.toEqual({ outcome: 'conflict', reason: 'expired' });
    await expect(service.refund(expired.id)).resolves.toEqual({
      outcome: 'conflict',
      reason: 'expired',
    });
  });

  it('returns not_found for an unknown order', async () => {
    const missing = randomUUID();

    await expect(service.simulatePayment(missing, 'success')).resolves.toEqual({
      outcome: 'not_found',
    });
    await expect(service.refund(missing)).resolves.toEqual({
      outcome: 'not_found',
    });
    await expect(service.expireOrder(missing)).resolves.toEqual({
      outcome: 'not_found',
    });
    await expect(service.findAvailableActions(missing)).resolves.toBeNull();
  });

  it('expires only overdue unpaid orders and is idempotent', async () => {
    const overdue = await insertOrder({
      expiresAt: await overdueExpiry(),
    });
    await expect(service.expireOrder(overdue.id)).resolves.toEqual({
      outcome: 'expired',
    });
    await expect(service.expireOrder(overdue.id)).resolves.toEqual({
      outcome: 'noop',
    });

    const paid = await insertOrder();
    await service.simulatePayment(paid.id, 'success');
    await expect(service.expireOrder(paid.id)).resolves.toEqual({
      outcome: 'noop',
    });
  });

  it('derives available actions from the database clock', async () => {
    const open = await insertOrder();
    await expect(service.findAvailableActions(open.id)).resolves.toEqual({
      canPay: true,
      canRefund: false,
    });

    const overdue = await insertOrder({
      expiresAt: await overdueExpiry(),
    });
    await expect(service.findAvailableActions(overdue.id)).resolves.toEqual({
      canPay: false,
      canRefund: false,
    });

    await service.simulatePayment(open.id, 'success');
    await expect(service.findAvailableActions(open.id)).resolves.toEqual({
      canPay: false,
      canRefund: true,
    });
  });

  it('serialises success against failure', async () => {
    const order = await insertOrder();

    await Promise.all([
      service.simulatePayment(order.id, 'success'),
      service.simulatePayment(order.id, 'failure'),
    ]);

    const result = await readOrder(order.id);
    expect(result.status).toBe('confirmed');
    expect(result.paymentStatus).toBe('paid');
  });

  it('serialises success against expiry', async () => {
    const order = await insertOrder({
      expiresAt: await overdueExpiry(),
    });

    await Promise.all([
      service.simulatePayment(order.id, 'success'),
      service.expireOrder(order.id),
    ]);

    const result = await readOrder(order.id);
    expect(result.status).toBe('expired');
    expect(result.paymentStatus).toBe('expired');
    expect(await readConfirmation(order.id)).toBeUndefined();
  });
});
