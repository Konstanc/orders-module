import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type {
  CustomerCountry,
  CustomerCurrency,
} from '../customers/customer.contract.js';
import type { Category as ApiCategory } from '../products/product.contract.js';

export const deliveryCountryEnum = pgEnum('delivery_country', ['GB', 'IE']);
export const orderCurrencyEnum = pgEnum('order_currency', ['GBP', 'EUR']);
export const categoryEnum = pgEnum('category', ['furniture', 'electronics']);

export type DeliveryCountry = (typeof deliveryCountryEnum.enumValues)[number];
export type Currency = (typeof orderCurrencyEnum.enumValues)[number];
export type Category = (typeof categoryEnum.enumValues)[number];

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
    // The client matches coupon codes case-insensitively, so two rows that
    // differ only by case would be ambiguous. Keep codes unique ignoring case.
    uniqueIndex('discount_coupons_customer_id_code_ci_unique').on(
      table.customerId,
      sql`lower(${table.code})`,
    ),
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

export const customersRelations = relations(customers, ({ many }) => ({
  discountCoupons: many(discountCoupons),
}));

export const discountCouponsRelations = relations(discountCoupons, ({ one }) => ({
  customer: one(customers, {
    fields: [discountCoupons.customerId],
    references: [customers.id],
  }),
}));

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
