import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Database } from '../db/database.module.js';
import type { Customer } from './customer.contract.js';
import { CustomersService } from './customers.service.js';

function createQueryMock(rows: Customer[]) {
  const limit = vi.fn().mockResolvedValue(rows);
  const where = vi.fn().mockReturnValue({ limit });
  const from = vi.fn().mockReturnValue({ where });
  const select = vi.fn().mockReturnValue({ from });

  return {
    db: { select } as unknown as Database,
    where,
    limit,
  };
}

function getFilter(where: ReturnType<typeof vi.fn>) {
  const condition = where.mock.calls[0][0] as SQL;
  return new PgDialect().sqlToQuery(condition);
}

const customer: Customer = {
  id: 'customer-1',
  name: 'Frank Herbert',
  email: 'frank.herbert@dune.com',
  deliveryCountry: 'GB',
  orderCurrency: 'GBP',
  completedOrdersCount: 2,
  abandonedOrdersCount: 3,
};

describe('CustomersService', () => {
  it('returns the customer matching the email', async () => {
    const { db } = createQueryMock([customer]);
    const service = new CustomersService(db);

    await expect(service.findByEmail(customer.email)).resolves.toEqual(
      customer,
    );
  });

  it('returns null when the email is unknown', async () => {
    const { db } = createQueryMock([]);
    const service = new CustomersService(db);

    await expect(service.findByEmail('nobody@example.com')).resolves.toBeNull();
  });

  it('normalizes the email before looking it up', async () => {
    const { db, where } = createQueryMock([customer]);
    const service = new CustomersService(db);

    await service.findByEmail('  FRANK.HERBERT@DUNE.COM  ');

    expect(getFilter(where).params).toEqual(['frank.herbert@dune.com']);
  });

  it('looks up at most one customer', async () => {
    const { db, limit } = createQueryMock([customer]);
    const service = new CustomersService(db);

    await service.findByEmail(customer.email);

    expect(limit).toHaveBeenCalledWith(1);
  });

  it('filters on the email column case-insensitively', async () => {
    const { db, where } = createQueryMock([customer]);
    const service = new CustomersService(db);

    await service.findByEmail(customer.email);

    expect(getFilter(where).sql).toContain('lower("customers"."email") = $1');
  });
});
