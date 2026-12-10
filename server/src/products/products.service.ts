import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, inArray, isNotNull, or } from 'drizzle-orm';
import { type Database, DRIZZLE } from '../db/database.module.js';
import { priceList, products } from '../db/schema.js';
import type { Product } from './product.contract.js';

export type ProductWithPrices = Product;

const productSelection = {
  id: products.id,
  name: products.name,
  shortDescription: products.shortDescription,
  inStock: products.inStock,
  allowSellingWhenOutOfStock: products.allowSellingWhenOutOfStock,
  category: products.category,
  gbpMinor: priceList.gbpMinor,
  eurMinor: priceList.eurMinor,
};

type ProductRow = {
  id: string;
  name: string;
  shortDescription: string;
  inStock: number;
  allowSellingWhenOutOfStock: boolean;
  category: Product['category'];
  gbpMinor: number | null;
  eurMinor: number | null;
};

function toProduct({
  gbpMinor,
  eurMinor,
  ...product
}: ProductRow): ProductWithPrices {
  return {
    ...product,
    prices:
      gbpMinor === null && eurMinor === null
        ? null
        : { gbpMinor, eurMinor },
  };
}

@Injectable()
export class ProductsService {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async findAll(availableOnly = true): Promise<ProductWithPrices[]> {
    const hasPrice = or(
      isNotNull(priceList.gbpMinor),
      isNotNull(priceList.eurMinor),
    );
    const isAvailable = or(
      gte(products.inStock, 1),
      eq(products.allowSellingWhenOutOfStock, true),
    );

    const rows = await this.db
      .select(productSelection)
      .from(products)
      .leftJoin(priceList, eq(priceList.productId, products.id))
      .where(availableOnly ? and(hasPrice, isAvailable) : undefined)
      .orderBy(products.name);

    return rows.map(toProduct);
  }

  /**
   * Loads the requested products, including unavailable ones, so order
   * placement can tell a missing product apart from an unavailable one.
   */
  async findByIds(ids: string[]): Promise<ProductWithPrices[]> {
    if (ids.length === 0) {
      return [];
    }

    const rows = await this.db
      .select(productSelection)
      .from(products)
      .leftJoin(priceList, eq(priceList.productId, products.id))
      .where(inArray(products.id, ids))
      .orderBy(products.name);

    return rows.map(toProduct);
  }
}
