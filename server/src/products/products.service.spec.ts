import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Database } from '../db/database.module.js';
import { type Category, products } from '../db/schema.js';
import { ProductsService } from './products.service.js';

type ProductRow = {
  id: string;
  name: string;
  shortDescription: string;
  inStock: number;
  allowSellingWhenOutOfStock: boolean;
  category: Category | null;
  gbpMinor: number | null;
  eurMinor: number | null;
};

function createQueryMock(rows: ProductRow[]) {
  const orderBy = vi.fn().mockResolvedValue(rows);
  const where = vi.fn().mockReturnValue({ orderBy });
  const leftJoin = vi.fn().mockReturnValue({ where });
  const from = vi.fn().mockReturnValue({ leftJoin });
  const select = vi.fn().mockReturnValue({ from });

  return {
    db: { select } as unknown as Database,
    select,
    where,
    orderBy,
  };
}

function getFilter(where: ReturnType<typeof vi.fn>) {
  const condition = where.mock.calls[0][0] as SQL;
  return new PgDialect().sqlToQuery(condition);
}

const productRows: ProductRow[] = [
  {
    id: 'product-1',
    name: 'Emperor Chair',
    shortDescription: 'A royal chair.',
    inStock: 10,
    allowSellingWhenOutOfStock: false,
    category: 'furniture',
    gbpMinor: 12_500,
    eurMinor: null,
  },
  {
    id: 'product-2',
    name: 'Power Bank',
    shortDescription: 'A portable power bank.',
    inStock: 0,
    allowSellingWhenOutOfStock: true,
    category: 'electronics',
    gbpMinor: null,
    eurMinor: null,
  },
  {
    id: 'product-3',
    name: 'Modular Sofa',
    shortDescription: 'A modular sofa.',
    inStock: 0,
    allowSellingWhenOutOfStock: true,
    category: 'furniture',
    gbpMinor: 129_900,
    eurMinor: 149_900,
  },
];

describe('ProductsService', () => {
  it('returns all products with their prices when availableOnly is false', async () => {
    const { db } = createQueryMock(productRows);
    const service = new ProductsService(db);

    await expect(service.findAll(false)).resolves.toEqual([
      {
        id: 'product-1',
        name: 'Emperor Chair',
        shortDescription: 'A royal chair.',
        inStock: 10,
        allowSellingWhenOutOfStock: false,
        category: 'furniture',
        prices: { gbpMinor: 12_500, eurMinor: null },
      },
      {
        id: 'product-2',
        name: 'Power Bank',
        shortDescription: 'A portable power bank.',
        inStock: 0,
        allowSellingWhenOutOfStock: true,
        category: 'electronics',
        prices: null,
      },
      {
        id: 'product-3',
        name: 'Modular Sofa',
        shortDescription: 'A modular sofa.',
        inStock: 0,
        allowSellingWhenOutOfStock: true,
        category: 'furniture',
        prices: { gbpMinor: 129_900, eurMinor: 149_900 },
      },
    ]);
  });

  it('does not filter when availableOnly is false', async () => {
    const { db, where } = createQueryMock(productRows);
    const service = new ProductsService(db);

    await service.findAll(false);

    expect(where).toHaveBeenCalledWith(undefined);
  });

  it('filters by default when availableOnly is not specified', async () => {
    const { db, where } = createQueryMock(productRows);
    const service = new ProductsService(db);

    await service.findAll();

    expect(getFilter(where).params).toEqual([1, true]);
  });

  it('filters by price and availability when availableOnly is true', async () => {
    const { db, where } = createQueryMock(productRows);
    const service = new ProductsService(db);

    await service.findAll(true);

    const { sql, params } = getFilter(where);

    expect(sql).toContain(
      '("price_list"."gbp_minor" is not null or "price_list"."eur_minor" is not null)',
    );
    expect(sql).toContain(
      '("products"."in_stock" >= $1 or "products"."allow_selling_when_out_of_stock" = $2)',
    );
    expect(params).toEqual([1, true]);
  });

  it('orders products by name', async () => {
    const { db, orderBy } = createQueryMock(productRows);
    const service = new ProductsService(db);

    await service.findAll(false);

    expect(orderBy).toHaveBeenCalledWith(products.name);
  });

  describe('findByIds', () => {
    it('returns the requested products, including unavailable ones', async () => {
      const { db } = createQueryMock(productRows);
      const service = new ProductsService(db);

      await expect(
        service.findByIds(['product-1', 'product-2', 'product-3']),
      ).resolves.toEqual([
        {
          id: 'product-1',
          name: 'Emperor Chair',
          shortDescription: 'A royal chair.',
          inStock: 10,
          allowSellingWhenOutOfStock: false,
          category: 'furniture',
          prices: { gbpMinor: 12_500, eurMinor: null },
        },
        {
          id: 'product-2',
          name: 'Power Bank',
          shortDescription: 'A portable power bank.',
          inStock: 0,
          allowSellingWhenOutOfStock: true,
          category: 'electronics',
          prices: null,
        },
        {
          id: 'product-3',
          name: 'Modular Sofa',
          shortDescription: 'A modular sofa.',
          inStock: 0,
          allowSellingWhenOutOfStock: true,
          category: 'furniture',
          prices: { gbpMinor: 129_900, eurMinor: 149_900 },
        },
      ]);
    });

    it('filters by the given ids', async () => {
      const { db, where } = createQueryMock(productRows);
      const service = new ProductsService(db);

      await service.findByIds(['product-1', 'product-2']);

      const { sql, params } = getFilter(where);

      expect(sql).toContain('"products"."id" in');
      expect(params).toEqual(['product-1', 'product-2']);
    });

    it('does not query the database when no ids are given', async () => {
      const { db, select } = createQueryMock(productRows);
      const service = new ProductsService(db);

      await expect(service.findByIds([])).resolves.toEqual([]);

      expect(select).not.toHaveBeenCalled();
    });
  });
});
