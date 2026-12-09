import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, isNotNull, or } from 'drizzle-orm';
import { type Database, DRIZZLE } from '../db/database.module.js';
import { type Category, priceList, products } from '../db/schema.js';

export type ProductPrices = {
  gbpMinor: number | null;
  eurMinor: number | null;
};

export type ProductWithPrices = {
  id: string;
  name: string;
  shortDescription: string;
  inStock: number;
  allowSellingWhenOutOfStock: boolean;
  category: Category | null;
  prices: ProductPrices | null;
};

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
      .select({
        id: products.id,
        name: products.name,
        shortDescription: products.shortDescription,
        inStock: products.inStock,
        allowSellingWhenOutOfStock: products.allowSellingWhenOutOfStock,
        category: products.category,
        gbpMinor: priceList.gbpMinor,
        eurMinor: priceList.eurMinor,
      })
      .from(products)
      .leftJoin(priceList, eq(priceList.productId, products.id))
      .where(availableOnly ? and(hasPrice, isAvailable) : undefined)
      .orderBy(products.name);

    return rows.map(({ gbpMinor, eurMinor, ...product }) => ({
      ...product,
      prices:
        gbpMinor === null && eurMinor === null
          ? null
          : { gbpMinor, eurMinor },
    }));
  }
}
