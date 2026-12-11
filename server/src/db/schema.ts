import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type {
  CustomerCountry,
  CustomerCurrency,
} from '../customers/customer.contract.js';
import type { Category as ApiCategory } from '../products/product.contract.js';
import type {
  EmailStatus as ApiEmailStatus,
  OrderStatus as ApiOrderStatus,
  PaymentStatus as ApiPaymentStatus,
} from '../orders/order.contract.js';

export const deliveryCountryEnum = pgEnum('delivery_country', ['GB', 'IE']);
export const orderCurrencyEnum = pgEnum('order_currency', ['GBP', 'EUR']);
export const categoryEnum = pgEnum('category', ['furniture', 'electronics']);
export const orderStatusEnum = pgEnum('order_status', [
  'awaiting_payment',
  'confirmed',
  'expired',
  'refunded',
]);
export const paymentStatusEnum = pgEnum('payment_status', [
  'pending',
  'failed',
  'paid',
  'expired',
  'refunded',
]);
export const emailStatusEnum = pgEnum('email_status', [
  'pending',
  'sent',
  'failed',
]);
export const orderEmailTypeEnum = pgEnum('order_email_type', [
  'order_confirmation',
]);

export type DeliveryCountry = (typeof deliveryCountryEnum.enumValues)[number];
export type Currency = (typeof orderCurrencyEnum.enumValues)[number];
export type Category = (typeof categoryEnum.enumValues)[number];
export type OrderStatus = (typeof orderStatusEnum.enumValues)[number];
export type PaymentStatus = (typeof paymentStatusEnum.enumValues)[number];
export type EmailStatus = (typeof emailStatusEnum.enumValues)[number];
export type OrderEmailType = (typeof orderEmailTypeEnum.enumValues)[number];

/**
 * Compile-time guards: every database enum must stay identical to the union
 * published in the API contract. A mismatch makes these types resolve to
 * `false` and fails the build.
 */
type AssertTrue<T extends true> = T;
export type DeliveryCountryMatchesApiContract = AssertTrue<
  [DeliveryCountry] extends [CustomerCountry]
    ? [CustomerCountry] extends [DeliveryCountry]
      ? true
      : false
    : false
>;
export type CurrencyMatchesApiContract = AssertTrue<
  [Currency] extends [CustomerCurrency]
    ? [CustomerCurrency] extends [Currency]
      ? true
      : false
    : false
>;
export type CategoryMatchesApiContract = AssertTrue<
  [Category] extends [ApiCategory]
    ? [ApiCategory] extends [Category]
      ? true
      : false
    : false
>;
export type OrderStatusMatchesApiContract = AssertTrue<
  [OrderStatus] extends [ApiOrderStatus]
    ? [ApiOrderStatus] extends [OrderStatus]
      ? true
      : false
    : false
>;
export type PaymentStatusMatchesApiContract = AssertTrue<
  [PaymentStatus] extends [ApiPaymentStatus]
    ? [ApiPaymentStatus] extends [PaymentStatus]
      ? true
      : false
    : false
>;
export type EmailStatusMatchesApiContract = AssertTrue<
  [EmailStatus] extends [ApiEmailStatus]
    ? [ApiEmailStatus] extends [EmailStatus]
      ? true
      : false
    : false
>;

export type DiscountCoupon = {
  code: string;
  expired: boolean;
  discountPercentage: number;
  category: Category | null;
};

export const customers = pgTable('customers', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  deliveryCountry: deliveryCountryEnum('delivery_country').notNull(),
  orderCurrency: orderCurrencyEnum('order_currency').notNull(),
  completedOrdersCount: integer('completed_orders_count').notNull().default(0),
  abandonedOrdersCount: integer('abandoned_orders_count').notNull().default(0),
});

export const discountCoupons = pgTable(
  'discount_coupons',
  {
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    expired: boolean('expired').notNull().default(false),
    discountPercentage: numeric('discount_percentage', {
      precision: 5,
      scale: 2,
      mode: 'number',
    }).notNull(),
    category: categoryEnum('category'),
  },
  (table) => [
    primaryKey({ columns: [table.customerId, table.code] }),
    check(
      'discount_coupons_percentage_range',
      sql`${table.discountPercentage} >= 0 and ${table.discountPercentage} <= 100`,
    ),
  ],
);

export const products = pgTable('products', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  shortDescription: text('short_description').notNull(),
  inStock: integer('in_stock').notNull().default(0),
  allowSellingWhenOutOfStock: boolean('allow_selling_when_out_of_stock')
    .notNull()
    .default(false),
  category: categoryEnum('category'),
});

export const priceList = pgTable('price_list', {
  productId: uuid('product_id')
    .primaryKey()
    .references(() => products.id, { onDelete: 'cascade' }),
  gbpMinor: integer('gbp_minor'),
  eurMinor: integer('eur_minor'),
});

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict' }),
    status: orderStatusEnum('status').notNull().default('awaiting_payment'),
    paymentStatus: paymentStatusEnum('payment_status')
      .notNull()
      .default('pending'),
    deliveryCountry: deliveryCountryEnum('delivery_country').notNull(),
    currency: orderCurrencyEnum('currency').notNull(),
    subtotalMinor: integer('subtotal_minor').notNull(),
    discountMinor: integer('discount_minor').notNull(),
    vatMinor: integer('vat_minor').notNull(),
    totalMinor: integer('total_minor').notNull(),
    vatRatePercent: numeric('vat_rate_percent', {
      precision: 5,
      scale: 2,
      mode: 'number',
    }).notNull(),
    couponCode: text('coupon_code'),
    couponDiscountPercentage: numeric('coupon_discount_percentage', {
      precision: 5,
      scale: 2,
      mode: 'number',
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    refundedAt: timestamp('refunded_at', { withTimezone: true }),
    refundAmountMinor: integer('refund_amount_minor'),
  },
  (table) => [
    check(
      'orders_amounts_non_negative',
      sql`${table.subtotalMinor} >= 0 and ${table.discountMinor} >= 0 and ${table.vatMinor} >= 0`,
    ),
    check(
      'orders_discount_within_subtotal',
      sql`${table.discountMinor} <= ${table.subtotalMinor}`,
    ),
    check(
      'orders_total_formula',
      sql`${table.totalMinor} = ${table.subtotalMinor} - ${table.discountMinor} + ${table.vatMinor}`,
    ),
    check(
      'orders_vat_rate_range',
      sql`${table.vatRatePercent} >= 0 and ${table.vatRatePercent} <= 100`,
    ),
    check(
      'orders_refund_consistency',
      sql`(${table.status} <> 'refunded' and ${table.refundAmountMinor} is null) or (${table.status} = 'refunded' and ${table.refundAmountMinor} = ${table.totalMinor})`,
    ),
    check(
      'orders_country_currency_consistency',
      sql`(${table.deliveryCountry} = 'GB' and ${table.currency} = 'GBP') or (${table.deliveryCountry} = 'IE' and ${table.currency} = 'EUR')`,
    ),
    check(
      'orders_status_payment_consistency',
      sql`(${table.status} = 'awaiting_payment' and ${table.paymentStatus} in ('pending', 'failed')) or (${table.status} = 'confirmed' and ${table.paymentStatus} = 'paid') or (${table.status} = 'expired' and ${table.paymentStatus} = 'expired') or (${table.status} = 'refunded' and ${table.paymentStatus} = 'refunded')`,
    ),
    check(
      'orders_coupon_pair_consistency',
      sql`(${table.couponCode} is null and ${table.couponDiscountPercentage} is null) or (${table.couponCode} is not null and ${table.couponDiscountPercentage} is not null)`,
    ),
    index('orders_customer_id_created_at_idx').on(
      table.customerId,
      table.createdAt.desc(),
    ),
    index('orders_awaiting_payment_expires_at_idx')
      .on(table.expiresAt)
      .where(sql`${table.status} = 'awaiting_payment'`),
    index('orders_paid_at_idx')
      .on(table.paidAt)
      .where(sql`${table.paidAt} is not null`),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').references(() => products.id, {
      onDelete: 'set null',
    }),
    name: text('name').notNull(),
    category: categoryEnum('category'),
    quantity: integer('quantity').notNull(),
    unitPriceMinor: integer('unit_price_minor').notNull(),
    lineSubtotalMinor: integer('line_subtotal_minor').notNull(),
    discountMinor: integer('discount_minor').notNull(),
    vatRatePercent: numeric('vat_rate_percent', {
      precision: 5,
      scale: 2,
      mode: 'number',
    }).notNull(),
    vatMinor: integer('vat_minor').notNull(),
    lineTotalMinor: integer('line_total_minor').notNull(),
  },
  (table) => [
    uniqueIndex('order_items_order_id_product_id_unique').on(
      table.orderId,
      table.productId,
    ),
    index('order_items_product_id_idx').on(table.productId),
    check(
      'order_items_quantity_range',
      sql`${table.quantity} > 0 and ${table.quantity} <= 99`,
    ),
    check(
      'order_items_amounts_non_negative',
      sql`${table.unitPriceMinor} >= 0 and ${table.lineSubtotalMinor} >= 0 and ${table.discountMinor} >= 0 and ${table.vatMinor} >= 0 and ${table.lineTotalMinor} >= 0`,
    ),
    check(
      'order_items_vat_rate_range',
      sql`${table.vatRatePercent} >= 0 and ${table.vatRatePercent} <= 100`,
    ),
    check(
      'order_items_discount_within_subtotal',
      sql`${table.discountMinor} <= ${table.lineSubtotalMinor}`,
    ),
    check(
      'order_items_total_formula',
      sql`${table.lineTotalMinor} = ${table.lineSubtotalMinor} - ${table.discountMinor} + ${table.vatMinor}`,
    ),
  ],
);

export const orderEmails = pgTable(
  'order_emails',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    type: orderEmailTypeEnum('type').notNull(),
    recipientEmail: text('recipient_email').notNull(),
    subject: text('subject').notNull(),
    body: text('body').notNull(),
    status: emailStatusEnum('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('order_emails_order_id_type_unique').on(
      table.orderId,
      table.type,
    ),
    index('order_emails_status_next_attempt_at_idx').on(
      table.status,
      table.nextAttemptAt,
    ),
    check('order_emails_attempts_non_negative', sql`${table.attempts} >= 0`),
  ],
);

export const customersRelations = relations(customers, ({ many }) => ({
  discountCoupons: many(discountCoupons),
  orders: many(orders),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  customer: one(customers, {
    fields: [orders.customerId],
    references: [customers.id],
  }),
  items: many(orderItems),
  emails: many(orderEmails),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  product: one(products, {
    fields: [orderItems.productId],
    references: [products.id],
  }),
}));

export const orderEmailsRelations = relations(orderEmails, ({ one }) => ({
  order: one(orders, {
    fields: [orderEmails.orderId],
    references: [orders.id],
  }),
}));

export const discountCouponsRelations = relations(
  discountCoupons,
  ({ one }) => ({
    customer: one(customers, {
      fields: [discountCoupons.customerId],
      references: [customers.id],
    }),
  }),
);

export const productsRelations = relations(products, ({ one }) => ({
  priceList: one(priceList, {
    fields: [products.id],
    references: [priceList.productId],
  }),
}));

export const priceListRelations = relations(priceList, ({ one }) => ({
  product: one(products, {
    fields: [priceList.productId],
    references: [products.id],
  }),
}));
