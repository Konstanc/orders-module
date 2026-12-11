import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { eq, inArray, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import type { Customer } from '../customers/customer.contract.js';
import type { Database } from '../db/database.constants.js';
import * as schema from '../db/schema.js';
import type { OrderJobs } from './order-jobs.js';
import { OrderTransitionsService } from './order-transitions.service.js';
import { OrdersService } from './orders.service.js';
import { VatService } from '../vat/vat.service.js';

const databaseUrl = process.env.ORDERS_TEST_DATABASE_URL;

const migrationsFolder = fileURLToPath(
  new URL('../../drizzle', import.meta.url),
);

describe.skipIf(!databaseUrl)('OrdersService (Postgres)', () => {
  let pool: Pool;
  let db: Database;
  let service: OrdersService;
  let customer: Customer;
  let otherCustomer: Customer;
  const scheduleExpiry = vi.fn(async () => {});
  const customerIds: string[] = [];
  const productIds: string[] = [];

  const PRODUCTS = {
    chair: randomUUID(),
    speaker: randomUUID(),
    sofa: randomUUID(),
    outOfStock: randomUUID(),
    noPrice: randomUUID(),
    cheap: randomUUID(),
    headphones: randomUUID(),
  };

  beforeAll(async () => {
    pool = new Pool({ connectionString: databaseUrl });
    db = drizzle(pool, { schema });
    await migrate(db, { migrationsFolder });

    const [savedCustomer] = await db
      .insert(schema.customers)
      .values({
        name: 'Order API Test',
        email: `order-api-test-${Date.now()}@example.com`,
        deliveryCountry: 'GB',
        orderCurrency: 'GBP',
      })
      .returning();
    customerIds.push(savedCustomer.id);
    customer = {
      id: savedCustomer.id,
      name: savedCustomer.name,
      email: savedCustomer.email,
      deliveryCountry: savedCustomer.deliveryCountry,
      orderCurrency: savedCustomer.orderCurrency,
      completedOrdersCount: savedCustomer.completedOrdersCount,
      abandonedOrdersCount: savedCustomer.abandonedOrdersCount,
      discountCoupons: [],
    };

    const [savedOtherCustomer] = await db
      .insert(schema.customers)
      .values({
        name: 'Order API Other',
        email: `order-api-other-${Date.now()}@example.com`,
        deliveryCountry: 'IE',
        orderCurrency: 'EUR',
      })
      .returning();
    customerIds.push(savedOtherCustomer.id);
    otherCustomer = {
      id: savedOtherCustomer.id,
      name: savedOtherCustomer.name,
      email: savedOtherCustomer.email,
      deliveryCountry: savedOtherCustomer.deliveryCountry,
      orderCurrency: savedOtherCustomer.orderCurrency,
      completedOrdersCount: savedOtherCustomer.completedOrdersCount,
      abandonedOrdersCount: savedOtherCustomer.abandonedOrdersCount,
      discountCoupons: [],
    };

    await db.insert(schema.products).values([
      {
        id: PRODUCTS.chair,
        name: 'Emperor Chair',
        shortDescription: 'A royal chair.',
        inStock: 10,
        allowSellingWhenOutOfStock: false,
        category: 'furniture',
      },
      {
        id: PRODUCTS.speaker,
        name: 'Aurora Smart Speaker',
        shortDescription: 'A room-filling speaker.',
        inStock: 10,
        allowSellingWhenOutOfStock: false,
        category: 'electronics',
      },
      {
        id: PRODUCTS.sofa,
        name: 'Modular Corner Sofa',
        shortDescription: 'A large sofa.',
        inStock: 0,
        allowSellingWhenOutOfStock: true,
        category: 'furniture',
      },
      {
        id: PRODUCTS.outOfStock,
        name: 'Sold Out Lamp',
        shortDescription: 'Not available.',
        inStock: 0,
        allowSellingWhenOutOfStock: false,
        category: 'furniture',
      },
      {
        id: PRODUCTS.noPrice,
        name: 'Unpriced Item',
        shortDescription: 'No price in any currency.',
        inStock: 10,
        allowSellingWhenOutOfStock: false,
        category: 'furniture',
      },
      {
        id: PRODUCTS.cheap,
        name: 'Tiny Sticker',
        shortDescription: 'Too cheap to discount visibly.',
        inStock: 10,
        allowSellingWhenOutOfStock: false,
        category: 'furniture',
      },
      {
        id: PRODUCTS.headphones,
        name: 'Sonic Headphones',
        shortDescription: 'EUR-only headphones.',
        inStock: 0,
        allowSellingWhenOutOfStock: false,
        category: 'electronics',
      },
    ]);
    productIds.push(...Object.values(PRODUCTS));

    await db.insert(schema.priceList).values([
      { productId: PRODUCTS.chair, gbpMinor: 12_500, eurMinor: null },
      { productId: PRODUCTS.speaker, gbpMinor: 8_000, eurMinor: null },
      { productId: PRODUCTS.sofa, gbpMinor: 129_900, eurMinor: 149_900 },
      { productId: PRODUCTS.outOfStock, gbpMinor: 1_000, eurMinor: null },
      { productId: PRODUCTS.noPrice, gbpMinor: null, eurMinor: null },
      { productId: PRODUCTS.cheap, gbpMinor: 1, eurMinor: null },
      { productId: PRODUCTS.headphones, gbpMinor: null, eurMinor: 8_900 },
    ]);

    await db.insert(schema.discountCoupons).values([
      {
        customerId: customer.id,
        code: 'ALL25',
        expired: false,
        discountPercentage: 25,
        category: null,
      },
      {
        customerId: customer.id,
        code: 'FURN20',
        expired: false,
        discountPercentage: 20,
        category: 'furniture',
      },
      {
        customerId: customer.id,
        code: 'EXPIRED10',
        expired: true,
        discountPercentage: 10,
        category: null,
      },
      {
        customerId: customer.id,
        code: 'ZERO0',
        expired: false,
        discountPercentage: 0,
        category: null,
      },
      {
        customerId: otherCustomer.id,
        code: 'OTHER50',
        expired: false,
        discountPercentage: 50,
        category: null,
      },
    ]);

    const jobs: OrderJobs = {
      scheduleExpiry,
      ensureExpiryJob: async () => {},
      enqueueConfirmation: async () => {},
      ensureConfirmationJob: async () => {},
      getExpiryJobState: async () => 'missing',
      getConfirmationJobState: async () => 'missing',
    };
    const transitions = new OrderTransitionsService(db, jobs);
    const config = new ConfigService({
      ORDER_PAYMENT_TIMEOUT_MINUTES: '10',
    });
    service = new OrdersService(
      db,
      new VatService(),
      transitions,
      jobs,
      config,
    );
  });

  beforeEach(() => {
    scheduleExpiry.mockClear();
  });

  afterAll(async () => {
    if (customerIds.length > 0) {
      await db
        .delete(schema.orders)
        .where(inArray(schema.orders.customerId, customerIds));
      await db
        .delete(schema.customers)
        .where(inArray(schema.customers.id, customerIds));
    }
    if (productIds.length > 0) {
      await db
        .delete(schema.priceList)
        .where(inArray(schema.priceList.productId, productIds));
      await db
        .delete(schema.products)
        .where(inArray(schema.products.id, productIds));
    }
    await pool?.end();
  });

  function sample(
    items: { productId: string; quantity: number }[] = [
      { productId: PRODUCTS.chair, quantity: 2 },
    ],
    couponCode?: string,
  ) {
    return { country: 'GB' as const, items, couponCode };
  }

  it('places an order with authoritative prices and a canonical coupon', async () => {
    const order = await service.placeOrder(
      customer,
      sample(undefined, 'all25'),
    );

    expect(order).toMatchObject({
      status: 'awaiting_payment',
      paymentStatus: 'pending',
      deliveryCountry: 'GB',
      currency: 'GBP',
      subtotalMinor: 25_000,
      discountMinor: 6_250,
      vatMinor: 3_750,
      totalMinor: 22_500,
      vatRatePercent: 20,
      coupon: { code: 'ALL25', discountPercentage: 25 },
      paidAt: null,
      refundedAt: null,
      refundAmountMinor: null,
      availableActions: { canPay: true, canRefund: false },
    });
    expect(order.items).toHaveLength(1);
    expect(order.items[0]).toMatchObject({
      productId: PRODUCTS.chair,
      name: 'Emperor Chair',
      category: 'furniture',
      quantity: 2,
      unitPriceMinor: 12_500,
      lineSubtotalMinor: 25_000,
      discountMinor: 6_250,
      vatRatePercent: 20,
      vatMinor: 3_750,
      lineTotalMinor: 22_500,
    });
    expect(Date.parse(order.expiresAt)).toBeGreaterThan(
      Date.parse(order.createdAt),
    );
    // The expiry job delay comes from the database deadline, not a client
    // clock: the configured window here is ten minutes.
    expect(scheduleExpiry).toHaveBeenCalledWith(
      order.id,
      expect.any(Number),
    );
    const [, remainingMs] = scheduleExpiry.mock.calls.at(-1) as [
      string,
      number,
    ];
    expect(remainingMs).toBeGreaterThan(9 * 60 * 1000);
    expect(remainingMs).toBeLessThanOrEqual(10 * 60 * 1000);

    const [stored] = await db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, order.id));
    expect(stored.couponCode).toBe('ALL25');
  });

  it('applies a category coupon only to eligible lines', async () => {
    const order = await service.placeOrder(
      customer,
      sample(
        [
          { productId: PRODUCTS.chair, quantity: 1 },
          { productId: PRODUCTS.speaker, quantity: 1 },
        ],
        'FURN20',
      ),
    );

    expect(order.subtotalMinor).toBe(20_500);
    expect(order.discountMinor).toBe(2_500);
    expect(order.vatMinor).toBe(3_600);
    expect(order.totalMinor).toBe(21_600);

    const chair = order.items.find((item) => item.productId === PRODUCTS.chair);
    const speaker = order.items.find(
      (item) => item.productId === PRODUCTS.speaker,
    );
    expect(chair?.discountMinor).toBe(2_500);
    expect(speaker?.discountMinor).toBe(0);
  });

  it('sells an out-of-stock product only when allowed', async () => {
    const order = await service.placeOrder(
      customer,
      sample([{ productId: PRODUCTS.sofa, quantity: 2 }]),
    );

    expect(order.items[0].quantity).toBe(2);
    expect(order.subtotalMinor).toBe(259_800);
  });

  it('derives currency and VAT from the delivery country', async () => {
    const order = await service.placeOrder(customer, {
      country: 'IE',
      items: [{ productId: PRODUCTS.sofa, quantity: 1 }],
    });

    expect(order).toMatchObject({
      deliveryCountry: 'IE',
      currency: 'EUR',
      subtotalMinor: 149_900,
      discountMinor: 0,
      vatRatePercent: 23,
      vatMinor: 34_477,
      totalMinor: 184_377,
    });
  });

  it('keeps the item snapshot after the product is deleted', async () => {
    const productId = randomUUID();
    await db.insert(schema.products).values({
      id: productId,
      name: 'Disposable Prop',
      shortDescription: 'Deleted after the order is placed.',
      inStock: 5,
      allowSellingWhenOutOfStock: false,
      category: 'furniture',
    });
    await db.insert(schema.priceList).values({
      productId,
      gbpMinor: 1_000,
      eurMinor: null,
    });
    productIds.push(productId);

    const order = await service.placeOrder(
      customer,
      sample([{ productId, quantity: 2 }]),
    );

    await db.delete(schema.products).where(eq(schema.products.id, productId));

    const reloaded = await service.getOrder(customer.id, order.id);
    expect(reloaded.items[0]).toMatchObject({
      productId: null,
      name: 'Disposable Prop',
      category: 'furniture',
      quantity: 2,
      unitPriceMinor: 1_000,
      lineSubtotalMinor: 2_000,
    });
  });

  it('rejects duplicate product IDs', async () => {
    await expect(
      service.placeOrder(
        customer,
        sample([
          { productId: PRODUCTS.chair, quantity: 1 },
          { productId: PRODUCTS.chair, quantity: 2 },
        ]),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects an unknown product', async () => {
    await expect(
      service.placeOrder(
        customer,
        sample([{ productId: randomUUID(), quantity: 1 }]),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a product without a price in the delivery currency', async () => {
    await expect(
      service.placeOrder(
        customer,
        sample([{ productId: PRODUCTS.noPrice, quantity: 1 }]),
      ),
    ).rejects.toThrow('has no GBP price');

    await expect(
      service.placeOrder(
        customer,
        sample([{ productId: PRODUCTS.headphones, quantity: 1 }]),
      ),
    ).rejects.toThrow('has no GBP price');
  });

  it('rejects unavailable and over-stock quantities', async () => {
    await expect(
      service.placeOrder(
        customer,
        sample([{ productId: PRODUCTS.outOfStock, quantity: 1 }]),
      ),
    ).rejects.toThrow('is not in stock');

    await expect(
      service.placeOrder(
        customer,
        sample([{ productId: PRODUCTS.chair, quantity: 11 }]),
      ),
    ).rejects.toThrow('Only 10 units');
  });

  it('rejects quantities outside the supported range', async () => {
    for (const quantity of [0, 100]) {
      await expect(
        service.placeOrder(
          customer,
          sample([{ productId: PRODUCTS.chair, quantity }]),
        ),
      ).rejects.toThrow('between 1 and 99');
    }
  });

  it('rejects invalid, expired, and another customer coupon', async () => {
    for (const couponCode of ['NOPE', 'EXPIRED10', 'OTHER50', 'ZERO0']) {
      await expect(
        service.placeOrder(customer, sample(undefined, couponCode)),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it('rejects a coupon that applies to no ordered line', async () => {
    await expect(
      service.placeOrder(
        customer,
        sample([{ productId: PRODUCTS.speaker, quantity: 1 }], 'FURN20'),
      ),
    ).rejects.toThrow('does not apply to any item');
  });

  it('rejects a coupon that produces no rounded discount', async () => {
    await expect(
      service.placeOrder(
        customer,
        sample([{ productId: PRODUCTS.cheap, quantity: 1 }], 'ALL25'),
      ),
    ).rejects.toThrow('produces no discount');
  });

  it('lists orders newest first with the total unit count', async () => {
    const older = await service.placeOrder(
      customer,
      sample([{ productId: PRODUCTS.chair, quantity: 1 }]),
    );
    await db
      .update(schema.orders)
      .set({ createdAt: sql`now() - interval '1 hour'` })
      .where(eq(schema.orders.id, older.id));

    const newer = await service.placeOrder(
      customer,
      sample([{ productId: PRODUCTS.chair, quantity: 3 }]),
    );

    const list = await service.listOrders(customer.id);
    expect(list[0]).toMatchObject({
      id: newer.id,
      unitCount: 3,
      totalMinor: newer.totalMinor,
      currency: 'GBP',
    });
    expect(list.map((summary) => summary.id)).toContain(older.id);
  });

  it('returns details and lightweight status for the owner only', async () => {
    const order = await service.placeOrder(
      customer,
      sample([{ productId: PRODUCTS.chair, quantity: 1 }]),
    );

    await expect(
      service.getOrder(customer.id, order.id),
    ).resolves.toMatchObject({
      id: order.id,
      availableActions: { canPay: true, canRefund: false },
    });
    await expect(
      service.getOrderStatus(customer.id, order.id),
    ).resolves.toMatchObject({
      id: order.id,
      status: 'awaiting_payment',
      paymentStatus: 'pending',
      paidAt: null,
      refundedAt: null,
      availableActions: { canPay: true, canRefund: false },
    });

    await expect(
      service.getOrder(otherCustomer.id, order.id),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.getOrderStatus(otherCustomer.id, order.id),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('serialises payment success, idempotency, failure, and refund through the API service', async () => {
    const order = await service.placeOrder(
      customer,
      sample([{ productId: PRODUCTS.chair, quantity: 1 }]),
    );

    const paid = await service.simulatePayment(
      customer.id,
      order.id,
      'success',
    );
    expect(paid.status).toBe('confirmed');
    expect(paid.paymentStatus).toBe('paid');
    expect(paid.availableActions).toEqual({
      canPay: false,
      canRefund: true,
    });

    await expect(
      service.simulatePayment(customer.id, order.id, 'success'),
    ).resolves.toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
    await expect(
      service.simulatePayment(customer.id, order.id, 'failure'),
    ).rejects.toThrow('already been paid');

    const refunded = await service.refund(customer.id, order.id);
    expect(refunded.status).toBe('refunded');
    expect(refunded.paymentStatus).toBe('refunded');
    expect(refunded.refundAmountMinor).toBe(refunded.totalMinor);
    expect(refunded.refundedAt).not.toBeNull();
    await expect(service.refund(customer.id, order.id)).resolves.toMatchObject({
      status: 'refunded',
    });

    const unpaid = await service.placeOrder(
      customer,
      sample([{ productId: PRODUCTS.chair, quantity: 1 }]),
    );
    await expect(service.refund(customer.id, unpaid.id)).rejects.toThrow(
      'Only paid orders',
    );
  });

  it('rejects actions on another customer order', async () => {
    const order = await service.placeOrder(
      customer,
      sample([{ productId: PRODUCTS.chair, quantity: 1 }]),
    );

    await expect(
      service.simulatePayment(otherCustomer.id, order.id, 'success'),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.refund(otherCustomer.id, order.id),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('marks a payment after the deadline as expired and returns 409 semantics', async () => {
    const order = await service.placeOrder(
      customer,
      sample([{ productId: PRODUCTS.chair, quantity: 1 }]),
    );
    await db
      .update(schema.orders)
      .set({ expiresAt: sql`now() - interval '1 minute'` })
      .where(eq(schema.orders.id, order.id));

    await expect(
      service.simulatePayment(customer.id, order.id, 'success'),
    ).rejects.toThrow('Order has expired');

    const [stored] = await db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, order.id));
    expect(stored.status).toBe('expired');
    expect(stored.paymentStatus).toBe('expired');
  });
});
