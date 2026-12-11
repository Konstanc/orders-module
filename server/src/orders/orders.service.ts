import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type {
  Customer,
  CustomerCurrency,
} from '../customers/customer.contract.js';
import { type Database, DRIZZLE } from '../db/database.module.js';
import {
  discountCoupons,
  orderItems,
  orders,
  priceList,
  products,
} from '../db/schema.js';
import type { CountryCode } from '../common/country.contract.js';
import type {
  Order,
  OrderItem,
  OrderStatusResponse,
  OrderSummary,
  CreateOrderRequest,
  SimulatePaymentRequest,
  PaymentStatus,
  OrderStatus,
} from './order.contract.js';
import type { Category } from '../products/product.contract.js';
import { ORDER_JOBS, type OrderJobs } from './order-jobs.js';
import { getOrderActions } from './order-lifecycle.js';
import { priceOrderLine, sumOrderTotals } from './order-pricing.js';
import {
  OrderTransitionsService,
  type PaymentSimulationResult,
  type RefundResult,
} from './order-transitions.service.js';
import { VatService } from '../vat/vat.service.js';

const DEFAULT_PAYMENT_TIMEOUT_MINUTES = 10;

type DatabaseTransaction = Parameters<
  Parameters<Database['transaction']>[0]
>[0];

type OrderRow = {
  id: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  deliveryCountry: CountryCode;
  currency: CustomerCurrency;
  subtotalMinor: number;
  discountMinor: number;
  vatMinor: number;
  totalMinor: number;
  vatRatePercent: number;
  couponCode: string | null;
  couponDiscountPercentage: number | null;
  createdAt: Date;
  updatedAt: Date;
  expiresAt: Date;
  paidAt: Date | null;
  refundedAt: Date | null;
  refundAmountMinor: number | null;
  now: string;
  expiresInMs: string;
};

type OrderItemRow = {
  productId: string | null;
  name: string;
  category: Category | null;
  quantity: number;
  unitPriceMinor: number;
  lineSubtotalMinor: number;
  discountMinor: number;
  vatRatePercent: number;
  vatMinor: number;
  lineTotalMinor: number;
};

type LoadedOrder = {
  row: OrderRow;
  items: OrderItemRow[];
};

const orderSelection = {
  id: orders.id,
  status: orders.status,
  paymentStatus: orders.paymentStatus,
  deliveryCountry: orders.deliveryCountry,
  currency: orders.currency,
  subtotalMinor: orders.subtotalMinor,
  discountMinor: orders.discountMinor,
  vatMinor: orders.vatMinor,
  totalMinor: orders.totalMinor,
  vatRatePercent: orders.vatRatePercent,
  couponCode: orders.couponCode,
  couponDiscountPercentage: orders.couponDiscountPercentage,
  createdAt: orders.createdAt,
  updatedAt: orders.updatedAt,
  expiresAt: orders.expiresAt,
  paidAt: orders.paidAt,
  refundedAt: orders.refundedAt,
  refundAmountMinor: orders.refundAmountMinor,
  // Values below are computed with the database clock. Raw SQL timestamp
  // scalars arrive as strings from the pg driver.
  now: sql<string>`now()`,
  expiresInMs: sql<string>`extract(epoch from (${orders.expiresAt} - now())) * 1000`,
};

const orderItemSelection = {
  productId: orderItems.productId,
  name: orderItems.name,
  category: orderItems.category,
  quantity: orderItems.quantity,
  unitPriceMinor: orderItems.unitPriceMinor,
  lineSubtotalMinor: orderItems.lineSubtotalMinor,
  discountMinor: orderItems.discountMinor,
  vatRatePercent: orderItems.vatRatePercent,
  vatMinor: orderItems.vatMinor,
  lineTotalMinor: orderItems.lineTotalMinor,
};

const pricingProductSelection = {
  id: products.id,
  name: products.name,
  category: products.category,
  inStock: products.inStock,
  allowSellingWhenOutOfStock: products.allowSellingWhenOutOfStock,
  gbpMinor: priceList.gbpMinor,
  eurMinor: priceList.eurMinor,
};

type PricingProductRow = {
  id: string;
  name: string;
  category: Category | null;
  inStock: number;
  allowSellingWhenOutOfStock: boolean;
  gbpMinor: number | null;
  eurMinor: number | null;
};

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);
  private readonly paymentTimeoutMinutes: number;

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly vatService: VatService,
    private readonly transitions: OrderTransitionsService,
    @Inject(ORDER_JOBS) private readonly orderJobs: OrderJobs,
    configService: ConfigService,
  ) {
    this.paymentTimeoutMinutes = readPaymentTimeout(configService);
  }

  async placeOrder(
    customer: Customer,
    request: CreateOrderRequest,
  ): Promise<Order> {
    const placed = await this.db.transaction(async (tx) => {
      const placedOrder = await this.createOrderInTransaction(
        tx,
        customer,
        request,
      );
      return placedOrder;
    });

    // The database sweep is the guaranteed expiry mechanism; this delayed job
    // is only an optimization and must never block or fail the response.
    void this.orderJobs
      .scheduleExpiry(placed.order.id, placed.expiresInMs)
      .catch((error: unknown) => {
        this.logger.error(
          `Could not schedule expiry job for order ${placed.order.id}`,
          error instanceof Error ? error.stack : String(error),
        );
      });

    return placed.order;
  }

  async listOrders(customerId: string): Promise<OrderSummary[]> {
    const rows = await this.db
      .select({
        id: orders.id,
        status: orders.status,
        paymentStatus: orders.paymentStatus,
        deliveryCountry: orders.deliveryCountry,
        currency: orders.currency,
        // sum() returns bigint, which the pg driver surfaces as a string.
        unitCount: sql<string>`coalesce(sum(${orderItems.quantity}), 0)`,
        totalMinor: orders.totalMinor,
        createdAt: orders.createdAt,
        expiresAt: orders.expiresAt,
      })
      .from(orders)
      .leftJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(eq(orders.customerId, customerId))
      .groupBy(orders.id)
      .orderBy(desc(orders.createdAt));

    return rows.map((row) => ({
      id: row.id,
      status: row.status,
      paymentStatus: row.paymentStatus,
      deliveryCountry: row.deliveryCountry,
      currency: row.currency,
      unitCount: Number(row.unitCount),
      totalMinor: row.totalMinor,
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
    }));
  }

  async getOrder(customerId: string, orderId: string): Promise<Order> {
    const loaded = await this.loadOrder(this.db, customerId, orderId);

    if (!loaded) {
      throw new NotFoundException('Order not found');
    }

    return this.toOrder(loaded);
  }

  async getOrderStatus(
    customerId: string,
    orderId: string,
  ): Promise<OrderStatusResponse> {
    const [row] = await this.db
      .select({
        id: orders.id,
        status: orders.status,
        paymentStatus: orders.paymentStatus,
        expiresAt: orders.expiresAt,
        paidAt: orders.paidAt,
        refundedAt: orders.refundedAt,
        now: sql<string>`now()`,
      })
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.customerId, customerId)))
      .limit(1);

    if (!row) {
      throw new NotFoundException('Order not found');
    }

    return {
      id: row.id,
      status: row.status,
      paymentStatus: row.paymentStatus,
      expiresAt: row.expiresAt.toISOString(),
      paidAt: row.paidAt?.toISOString() ?? null,
      refundedAt: row.refundedAt?.toISOString() ?? null,
      availableActions: getOrderActions(
        {
          status: row.status,
          paymentStatus: row.paymentStatus,
          expiresAt: row.expiresAt,
        },
        new Date(row.now),
      ),
    };
  }

  async simulatePayment(
    customerId: string,
    orderId: string,
    outcome: SimulatePaymentRequest['outcome'],
  ): Promise<Order> {
    await this.assertOrderOwned(customerId, orderId);

    const result: PaymentSimulationResult =
      await this.transitions.simulatePayment(orderId, outcome);

    switch (result.outcome) {
      case 'paid':
      case 'failed':
      case 'already_paid':
        return this.getOrder(customerId, orderId);
      case 'expired':
        throw new ConflictException('Order has expired');
      case 'conflict':
        throw new ConflictException(paymentConflictMessage(result.reason));
      case 'not_found':
        throw new NotFoundException('Order not found');
    }
  }

  async refund(customerId: string, orderId: string): Promise<Order> {
    await this.assertOrderOwned(customerId, orderId);

    const result: RefundResult = await this.transitions.refund(orderId);

    switch (result.outcome) {
      case 'refunded':
      case 'already_refunded':
        return this.getOrder(customerId, orderId);
      case 'conflict':
        throw new ConflictException(refundConflictMessage(result.reason));
      case 'not_found':
        throw new NotFoundException('Order not found');
    }
  }

  private async createOrderInTransaction(
    tx: DatabaseTransaction,
    customer: Customer,
    request: CreateOrderRequest,
  ): Promise<{ order: Order; expiresInMs: number }> {
    const items = request.items ?? [];

    if (items.length === 0) {
      throw new BadRequestException('items must contain at least one item');
    }

    const productIds = items.map((item) => item.productId);
    const uniqueProductIds = new Set(productIds);

    if (uniqueProductIds.size !== productIds.length) {
      throw new BadRequestException(
        'Duplicate product IDs are not allowed in one order',
      );
    }

    for (const item of items) {
      if (
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > 99
      ) {
        throw new BadRequestException(
          'Each item quantity must be an integer between 1 and 99',
        );
      }
    }

    const country = request.country;
    const currency: CustomerCurrency = country === 'GB' ? 'GBP' : 'EUR';
    const vatRate = this.vatService
      .findAll()
      .find((rate) => rate.country === country);

    if (!vatRate) {
      throw new BadRequestException(`Unsupported delivery country: ${country}`);
    }

    const couponCode = request.couponCode?.trim();
    if (request.couponCode !== undefined && couponCode === '') {
      throw new BadRequestException('couponCode must not be empty');
    }

    const coupon = couponCode
      ? await this.findCoupon(tx, customer.id, couponCode)
      : null;

    const productRows = await tx
      .select(pricingProductSelection)
      .from(products)
      .leftJoin(priceList, eq(priceList.productId, products.id))
      .where(inArray(products.id, [...uniqueProductIds]));

    const productsById = new Map(
      productRows.map((product) => [product.id, product]),
    );

    for (const productId of uniqueProductIds) {
      if (!productsById.has(productId)) {
        throw new BadRequestException(`Product ${productId} was not found`);
      }
    }

    const pricedItems = items.map((item) => {
      const product = productsById.get(item.productId) as PricingProductRow;
      const unitPriceMinor =
        currency === 'GBP' ? product.gbpMinor : product.eurMinor;

      if (
        unitPriceMinor === null ||
        !Number.isInteger(unitPriceMinor) ||
        unitPriceMinor < 0
      ) {
        throw new BadRequestException(
          `Product ${product.name} has no ${currency} price`,
        );
      }

      if (!product.allowSellingWhenOutOfStock) {
        if (product.inStock < 1) {
          throw new BadRequestException(
            `Product ${product.name} is not in stock`,
          );
        }

        if (item.quantity > product.inStock) {
          throw new BadRequestException(
            `Only ${product.inStock} units of ${product.name} are available`,
          );
        }
      }

      const couponApplies =
        coupon !== null &&
        (coupon.category === null || coupon.category === product.category);

      return priceOrderLine({
        productId: product.id,
        name: product.name,
        category: product.category,
        quantity: item.quantity,
        unitPriceMinor,
        vatRatePercent: vatRate.ratePercent,
        discountPercentage: couponApplies ? coupon.discountPercentage : null,
      });
    });

    if (coupon) {
      const appliesToAnyLine =
        coupon.category === null ||
        pricedItems.some((item) => item.category === coupon.category);

      if (!appliesToAnyLine) {
        throw new BadRequestException(
          'Coupon does not apply to any item in this order',
        );
      }

      if (!pricedItems.some((item) => item.discountMinor > 0)) {
        throw new BadRequestException(
          'Coupon produces no discount for this order',
        );
      }
    }

    const totals = sumOrderTotals(pricedItems);

    const [inserted] = await tx
      .insert(orders)
      .values({
        customerId: customer.id,
        status: 'awaiting_payment',
        paymentStatus: 'pending',
        deliveryCountry: country,
        currency,
        subtotalMinor: totals.subtotalMinor,
        discountMinor: totals.discountMinor,
        vatMinor: totals.vatMinor,
        totalMinor: totals.totalMinor,
        vatRatePercent: vatRate.ratePercent,
        couponCode: coupon?.code ?? null,
        couponDiscountPercentage: coupon?.discountPercentage ?? null,
        // Compute the deadline from the database clock so it cannot drift from
        // the clock used by payment and expiry checks.
        expiresAt: sql`now() + (${this.paymentTimeoutMinutes}::numeric * interval '1 minute')`,
      })
      .returning({ id: orders.id });

    await tx.insert(orderItems).values(
      pricedItems.map((item) => ({
        orderId: inserted.id,
        productId: item.productId,
        name: item.name,
        category: item.category,
        quantity: item.quantity,
        unitPriceMinor: item.unitPriceMinor,
        lineSubtotalMinor: item.lineSubtotalMinor,
        discountMinor: item.discountMinor,
        vatRatePercent: item.vatRatePercent,
        vatMinor: item.vatMinor,
        lineTotalMinor: item.lineTotalMinor,
      })),
    );

    const loaded = await this.loadOrder(tx, customer.id, inserted.id);

    if (!loaded) {
      throw new Error(`Order ${inserted.id} disappeared during placement`);
    }

    return {
      order: this.toOrder(loaded),
      expiresInMs: Math.max(0, Number(loaded.row.expiresInMs)),
    };
  }

  private async findCoupon(
    tx: DatabaseTransaction,
    customerId: string,
    couponCode: string,
  ): Promise<{
    code: string;
    discountPercentage: number;
    category: Category | null;
  }> {
    const [coupon] = await tx
      .select({
        code: discountCoupons.code,
        discountPercentage: discountCoupons.discountPercentage,
        category: discountCoupons.category,
        expired: discountCoupons.expired,
      })
      .from(discountCoupons)
      .where(
        and(
          eq(discountCoupons.customerId, customerId),
          eq(sql`lower(${discountCoupons.code})`, couponCode.toLowerCase()),
        ),
      )
      .limit(1);

    if (
      !coupon ||
      coupon.expired ||
      !Number.isFinite(coupon.discountPercentage) ||
      coupon.discountPercentage <= 0 ||
      coupon.discountPercentage > 100
    ) {
      throw new BadRequestException('Coupon is invalid or has expired');
    }

    return coupon;
  }

  private async assertOrderOwned(
    customerId: string,
    orderId: string,
  ): Promise<void> {
    const [owned] = await this.db
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.customerId, customerId)))
      .limit(1);

    if (!owned) {
      throw new NotFoundException('Order not found');
    }
  }

  private async loadOrder(
    executor: Database | DatabaseTransaction,
    customerId: string,
    orderId: string,
  ): Promise<LoadedOrder | null> {
    const [row] = await executor
      .select(orderSelection)
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.customerId, customerId)))
      .limit(1);

    if (!row) {
      return null;
    }

    const items = await executor
      .select(orderItemSelection)
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId))
      .orderBy(orderItems.name);

    return { row, items };
  }

  private toOrder(loaded: LoadedOrder): Order {
    const { row } = loaded;

    return {
      id: row.id,
      status: row.status,
      paymentStatus: row.paymentStatus,
      deliveryCountry: row.deliveryCountry,
      currency: row.currency,
      items: loaded.items.map((item) => this.toOrderItem(item)),
      subtotalMinor: row.subtotalMinor,
      discountMinor: row.discountMinor,
      vatMinor: row.vatMinor,
      totalMinor: row.totalMinor,
      vatRatePercent: row.vatRatePercent,
      coupon:
        row.couponCode !== null && row.couponDiscountPercentage !== null
          ? {
              code: row.couponCode,
              discountPercentage: row.couponDiscountPercentage,
            }
          : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      paidAt: row.paidAt?.toISOString() ?? null,
      refundedAt: row.refundedAt?.toISOString() ?? null,
      refundAmountMinor: row.refundAmountMinor,
      availableActions: getOrderActions(
        {
          status: row.status,
          paymentStatus: row.paymentStatus,
          expiresAt: row.expiresAt,
        },
        new Date(row.now),
      ),
    };
  }

  private toOrderItem(row: OrderItemRow): OrderItem {
    return {
      productId: row.productId,
      name: row.name,
      category: row.category,
      quantity: row.quantity,
      unitPriceMinor: row.unitPriceMinor,
      lineSubtotalMinor: row.lineSubtotalMinor,
      discountMinor: row.discountMinor,
      vatRatePercent: row.vatRatePercent,
      vatMinor: row.vatMinor,
      lineTotalMinor: row.lineTotalMinor,
    };
  }
}

function readPaymentTimeout(configService: ConfigService): number {
  const configured = Number(
    configService.get<string>('ORDER_PAYMENT_TIMEOUT_MINUTES'),
  );

  return Number.isFinite(configured) && configured > 0
    ? configured
    : DEFAULT_PAYMENT_TIMEOUT_MINUTES;
}

function paymentConflictMessage(
  reason: 'already_paid' | 'refunded' | 'expired' | 'not_payable',
): string {
  switch (reason) {
    case 'already_paid':
      return 'Order has already been paid';
    case 'refunded':
      return 'Order has been refunded';
    case 'expired':
      return 'Order has expired';
    case 'not_payable':
      return 'Payment is not allowed for this order';
  }
}

function refundConflictMessage(
  reason: 'already_paid' | 'refunded' | 'expired' | 'not_payable',
): string {
  switch (reason) {
    case 'not_payable':
      return 'Only paid orders can be refunded';
    case 'expired':
      return 'Order has expired';
    case 'refunded':
      return 'Order has already been refunded';
    case 'already_paid':
      return 'Order has already been paid';
  }
}
