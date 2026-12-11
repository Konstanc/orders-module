import type { CountryCode } from '../common/country.contract.js';
import type { CustomerCurrency } from '../customers/customer.contract.js';
import type { Category } from '../products/product.contract.js';

export type OrderEmailItemSnapshot = {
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

export type OrderEmailOrderSnapshot = {
  id: string;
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
  expiresAt: Date;
  paidAt: Date | null;
};

export type OrderConfirmationEmailInput = {
  order: OrderEmailOrderSnapshot;
  items: OrderEmailItemSnapshot[];
};

export type OrderEmailMessage = {
  subject: string;
  body: string;
};

/**
 * Formats a minor-unit amount without locale lookups, so the renderer stays
 * pure and produces the same text on every machine.
 */
export function formatOrderAmount(
  currency: CustomerCurrency,
  amountMinor: number,
): string {
  return `${currency} ${(amountMinor / 100).toFixed(2)}`;
}

function formatPercent(value: number): string {
  return `${value}%`;
}

function formatTimestamp(value: Date | null): string {
  return value ? value.toISOString() : 'n/a';
}

/**
 * Renders the simulated order-confirmation email. This function performs no
 * I/O: a rendering failure is logged by the caller and repaired by
 * reconciliation instead of failing a successful payment.
 */
export function renderOrderConfirmationEmail(
  input: OrderConfirmationEmailInput,
): OrderEmailMessage {
  const { order, items } = input;
  const lines: string[] = [
    `Order ${order.id} confirmed`,
    '',
    'Thank you for your order.',
    '',
    `Delivery country: ${order.deliveryCountry}`,
    `Currency: ${order.currency}`,
    `Placed: ${formatTimestamp(order.createdAt)}`,
    `Paid: ${formatTimestamp(order.paidAt)}`,
    `Payment deadline: ${formatTimestamp(order.expiresAt)}`,
    '',
    'Items:',
  ];

  if (items.length === 0) {
    lines.push('- (no items)');
  }

  for (const item of items) {
    const category = item.category ? ` [${item.category}]` : '';

    lines.push(
      `- ${item.quantity} x ${item.name}${category}`,
      `  Unit price: ${formatOrderAmount(order.currency, item.unitPriceMinor)}`,
      `  Subtotal: ${formatOrderAmount(order.currency, item.lineSubtotalMinor)}`,
      `  Discount: ${formatOrderAmount(order.currency, item.discountMinor)}`,
      `  VAT (${formatPercent(item.vatRatePercent)}): ${formatOrderAmount(order.currency, item.vatMinor)}`,
      `  Line total: ${formatOrderAmount(order.currency, item.lineTotalMinor)}`,
    );
  }

  const coupon =
    order.couponCode && order.couponDiscountPercentage !== null
      ? ` (${order.couponCode}, ${formatPercent(order.couponDiscountPercentage)})`
      : '';

  lines.push(
    '',
    `Subtotal: ${formatOrderAmount(order.currency, order.subtotalMinor)}`,
    `Discount${coupon}: ${formatOrderAmount(order.currency, order.discountMinor)}`,
    `VAT (${formatPercent(order.vatRatePercent)}): ${formatOrderAmount(order.currency, order.vatMinor)}`,
    `Total: ${formatOrderAmount(order.currency, order.totalMinor)}`,
  );

  return {
    subject: `Order ${order.id} confirmed`,
    body: lines.join('\n'),
  };
}
