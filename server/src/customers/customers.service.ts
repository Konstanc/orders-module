import { Inject, Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { type Database, DRIZZLE } from '../db/database.module.js';
import { customers } from '../db/schema.js';
import type { Customer } from './customer.contract.js';

@Injectable()
export class CustomersService {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async findByEmail(email: string): Promise<Customer | null> {
    const [customer] = await this.db
      .select({
        id: customers.id,
        name: customers.name,
        email: customers.email,
        deliveryCountry: customers.deliveryCountry,
        orderCurrency: customers.orderCurrency,
        completedOrdersCount: customers.completedOrdersCount,
        abandonedOrdersCount: customers.abandonedOrdersCount,
      })
      .from(customers)
      // Compare case-insensitively so a row stored with different casing still
      // signs in; the input is normalized for the common all-lowercase case.
      .where(eq(sql`lower(${customers.email})`, email.trim().toLowerCase()))
      .limit(1);

    return customer ?? null;
  }
}
