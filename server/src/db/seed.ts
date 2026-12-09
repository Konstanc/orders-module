import { sql } from 'drizzle-orm';
import type { Database } from './database.constants.js';
import {
  type Category,
  customers,
  type Currency,
  type DeliveryCountry,
  discountCoupons,
  priceList,
  products,
} from './schema.js';

type CouponSeed = {
  code: string;
  expired: boolean;
  discountPercentage: number;
  category: Category | null;
};

type CustomerSeed = {
  name: string;
  email: string;
  deliveryCountry: DeliveryCountry;
  orderCurrency: Currency;
  completedOrdersCount: number;
  abandonedOrdersCount: number;
  coupons: CouponSeed[];
};

export const customerSeeds: CustomerSeed[] = [
  {
    name: 'Frank Herbert',
    email: 'frank.herbert@dune.com',
    deliveryCountry: 'GB',
    orderCurrency: 'GBP',
    completedOrdersCount: 2,
    abandonedOrdersCount: 3,
    coupons: [
      {
        code: 'FURNITURE20',
        expired: false,
        discountPercentage: 20,
        category: 'furniture',
      },
      {
        code: 'ELECTRONICS30',
        expired: true,
        discountPercentage: 30,
        category: 'electronics',
      },
      {
        code: 'ALL25',
        expired: false,
        discountPercentage: 25,
        category: null,
      },
    ],
  },
  {
    name: 'Arthur Clarke',
    email: 'arthur.clarke@rama.com',
    deliveryCountry: 'IE',
    orderCurrency: 'EUR',
    completedOrdersCount: 0,
    abandonedOrdersCount: 0,
    coupons: [],
  },
];

type ProductSeed = {
  id: string;
  name: string;
  shortDescription: string;
  inStock: number;
  allowSellingWhenOutOfStock: boolean;
  category: Category | null;
  gbpMinor: number | null;
  eurMinor: number | null;
};

export const productSeeds: ProductSeed[] = [
  {
    id: '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e01',
    name: 'Emperor\'s Chair',
    shortDescription: 'Huge chair that will let you feel like a royal.',
    inStock: 10,
    allowSellingWhenOutOfStock: false,
    category: 'furniture',
    gbpMinor: 12500,
    eurMinor: null,
  },
  {
    id: '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e02',
    name: 'Sonic Bluetooth Headphones',
    shortDescription: 'Over-ear wireless headphones with active noise cancelling.',
    inStock: 0,
    allowSellingWhenOutOfStock: false,
    category: 'electronics',
    gbpMinor: null,
    eurMinor: 8900,
  },
  {
    id: '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e03',
    name: 'Modular Corner Sofa',
    shortDescription: 'Five-seat modular sofa in stain-resistant boucle fabric.',
    inStock: 0,
    allowSellingWhenOutOfStock: true,
    category: 'furniture',
    gbpMinor: 129900,
    eurMinor: 149900,
  },
  {
    id: '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e04',
    name: 'Volt Portable Power Bank',
    shortDescription: '20,000 mAh USB-C power bank with fast charging.',
    inStock: 10,
    allowSellingWhenOutOfStock: true,
    category: 'electronics',
    gbpMinor: null,
    eurMinor: null,
  },
  {
    id: '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e05',
    name: 'Walnut Bedside Table',
    shortDescription: 'Two-drawer walnut bedside table with brass handles.',
    inStock: 0,
    allowSellingWhenOutOfStock: true,
    category: 'furniture',
    gbpMinor: 15_900,
    eurMinor: null,
  },
  {
    id: '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e06',
    name: 'Aurora Smart Speaker',
    shortDescription: 'Room-filling smart speaker with voice assistant support.',
    inStock: 10,
    allowSellingWhenOutOfStock: true,
    category: 'electronics',
    gbpMinor: 7_999,
    eurMinor: 8_999,
  },
  {
    id: '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e07',
    name: 'Cedar Coat Stand',
    shortDescription: 'Tall cedar coat stand with six rounded pegs.',
    inStock: 10,
    allowSellingWhenOutOfStock: false,
    category: 'furniture',
    gbpMinor: null,
    eurMinor: 5_900,
  },
  {
    id: '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e08',
    name: 'Nimbus Mechanical Keyboard',
    shortDescription: 'Hot-swappable mechanical keyboard with RGB backlight.',
    inStock: 0,
    allowSellingWhenOutOfStock: false,
    category: 'electronics',
    gbpMinor: 10_900,
    eurMinor: 11_900,
  },
];

export type SeedResult = {
  customerCount: number;
  couponCount: number;
  productCount: number;
  priceListCount: number;
};

export async function seedDatabase(db: Database): Promise<SeedResult> {
  await db.transaction(async (tx) => {
    for (const { coupons, ...customer } of customerSeeds) {
      const [savedCustomer] = await tx
        .insert(customers)
        .values(customer)
        .onConflictDoUpdate({
          target: customers.email,
          set: {
            name: customer.name,
            deliveryCountry: customer.deliveryCountry,
            orderCurrency: customer.orderCurrency,
            completedOrdersCount: customer.completedOrdersCount,
            abandonedOrdersCount: customer.abandonedOrdersCount,
          },
        })
        .returning({ id: customers.id });

      if (coupons.length === 0) {
        continue;
      }

      await tx
        .insert(discountCoupons)
        .values(
          coupons.map((coupon) => ({
            ...coupon,
            customerId: savedCustomer.id,
          })),
        )
        .onConflictDoUpdate({
          target: [discountCoupons.customerId, discountCoupons.code],
          set: {
            expired: sql`excluded.expired`,
            discountPercentage: sql`excluded.discount_percentage`,
            category: sql`excluded.category`,
          },
        });
    }

    for (const { gbpMinor, eurMinor, ...product } of productSeeds) {
      await tx
        .insert(products)
        .values(product)
        .onConflictDoUpdate({
          target: products.id,
          set: {
            name: product.name,
            shortDescription: product.shortDescription,
            inStock: product.inStock,
            allowSellingWhenOutOfStock: product.allowSellingWhenOutOfStock,
            category: product.category,
          },
        });

      await tx
        .insert(priceList)
        .values({ productId: product.id, gbpMinor, eurMinor })
        .onConflictDoUpdate({
          target: priceList.productId,
          set: { gbpMinor, eurMinor },
        });
    }
  });

  return {
    customerCount: customerSeeds.length,
    couponCount: customerSeeds.reduce(
      (total, customer) => total + customer.coupons.length,
      0,
    ),
    productCount: productSeeds.length,
    priceListCount: productSeeds.length,
  };
}
