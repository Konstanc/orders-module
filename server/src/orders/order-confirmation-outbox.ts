import { and, eq, notExists, sql } from 'drizzle-orm';
import type { Database } from '../db/database.module.js';
import { customers, orderEmails, orderItems, orders } from '../db/schema.js';
import { renderOrderConfirmationEmail } from './order-email.js';

type DatabaseTransaction = Parameters<
  Parameters<Database['transaction']>[0]
>[0];

type Executor = Database | DatabaseTransaction;

export type EnsureConfirmationResult =
  'inserted' | 'pending' | 'not_pending' | 'missing';

/**
 * Loads the persisted order snapshot, renders the confirmation email with the
 * pure renderer, and inserts one outbox row. `onConflictDoNothing` makes a
 * retried payment or a concurrent reconciliation repair harmless.
 */
export async function ensureOrderConfirmationOutbox(
  executor: Executor,
  orderId: string,
): Promise<EnsureConfirmationResult> {
  const [order] = await executor
    .select({
      id: orders.id,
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
      expiresAt: orders.expiresAt,
      paidAt: orders.paidAt,
      recipientEmail: customers.email,
    })
    .from(orders)
    .innerJoin(customers, eq(orders.customerId, customers.id))
    .where(eq(orders.id, orderId));

  if (!order) {
    return 'missing';
  }

  const items = await executor
    .select({
      name: orderItems.name,
      category: orderItems.category,
      quantity: orderItems.quantity,
      unitPriceMinor: orderItems.unitPriceMinor,
      lineSubtotalMinor: orderItems.lineSubtotalMinor,
      discountMinor: orderItems.discountMinor,
      vatRatePercent: orderItems.vatRatePercent,
      vatMinor: orderItems.vatMinor,
      lineTotalMinor: orderItems.lineTotalMinor,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));

  const { recipientEmail, ...orderSnapshot } = order;
  const message = renderOrderConfirmationEmail({
    order: orderSnapshot,
    items,
  });

  const inserted = await executor
    .insert(orderEmails)
    .values({
      orderId,
      type: 'order_confirmation',
      recipientEmail,
      subject: message.subject,
      body: message.body,
    })
    .onConflictDoNothing({
      target: [orderEmails.orderId, orderEmails.type],
    })
    .returning({ id: orderEmails.id });

  if (inserted.length > 0) {
    return 'inserted';
  }

  const [existing] = await executor
    .select({ status: orderEmails.status })
    .from(orderEmails)
    .where(
      and(
        eq(orderEmails.orderId, orderId),
        eq(orderEmails.type, 'order_confirmation'),
      ),
    )
    .limit(1);

  return existing?.status === 'pending' ? 'pending' : 'not_pending';
}

/**
 * Repairs orders that were paid but never got an outbox row. The scan is
 * bounded by the repair window so every sweep does not walk the full history.
 */
export async function repairMissingConfirmationOutbox(
  db: Database,
  options: { windowHours: number; batchSize: number },
): Promise<number> {
  const missing = await db
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        sql`${orders.paidAt} is not null`,
        sql`${orders.paidAt} >= now() - (${options.windowHours}::numeric * interval '1 hour')`,
        notExists(
          db
            .select({ one: sql`1` })
            .from(orderEmails)
            .where(
              and(
                eq(orderEmails.orderId, orders.id),
                eq(orderEmails.type, 'order_confirmation'),
              ),
            ),
        ),
      ),
    )
    .orderBy(orders.paidAt)
    .limit(options.batchSize);

  let repaired = 0;

  for (const row of missing) {
    const result = await ensureOrderConfirmationOutbox(db, row.id);

    if (result === 'inserted') {
      repaired += 1;
    }
  }

  return repaired;
}
