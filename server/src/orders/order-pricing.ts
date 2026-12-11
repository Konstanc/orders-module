import type { Category } from '../products/product.contract.js';
import type { OrderItem } from './order.contract.js';

/**
 * Input for one priced order line. `discountPercentage` is `null` when the
 * coupon does not apply to this line, so the helper never needs to know about
 * coupon eligibility rules.
 */
export type OrderPricingLineInput = {
  productId: string;
  name: string;
  category: Category | null;
  quantity: number;
  unitPriceMinor: number;
  vatRatePercent: number;
  discountPercentage: number | null;
};

export type OrderPricingTotals = {
  subtotalMinor: number;
  discountMinor: number;
  vatMinor: number;
  totalMinor: number;
};

/**
 * Rounding matches the client cart: whole minor units, half up (JavaScript
 * `Math.round` for non-negative amounts).
 */
export function roundMinor(value: number): number {
  return Math.round(value);
}

/**
 * Prices one order line. Discount and VAT are computed independently per line,
 * so a category coupon discounts only eligible lines and VAT is charged on the
 * discounted line amount. The order totals are sums of these line values.
 */
export function priceOrderLine(input: OrderPricingLineInput): OrderItem {
  const lineSubtotalMinor = input.unitPriceMinor * input.quantity;
  const discountMinor =
    input.discountPercentage === null
      ? 0
      : roundMinor((lineSubtotalMinor * input.discountPercentage) / 100);
  const taxableMinor = lineSubtotalMinor - discountMinor;
  const vatMinor = roundMinor((taxableMinor * input.vatRatePercent) / 100);

  return {
    productId: input.productId,
    name: input.name,
    category: input.category,
    quantity: input.quantity,
    unitPriceMinor: input.unitPriceMinor,
    lineSubtotalMinor,
    discountMinor,
    vatRatePercent: input.vatRatePercent,
    vatMinor,
    lineTotalMinor: taxableMinor + vatMinor,
  };
}

export function sumOrderTotals(items: OrderItem[]): OrderPricingTotals {
  return items.reduce<OrderPricingTotals>(
    (totals, item) => ({
      subtotalMinor: totals.subtotalMinor + item.lineSubtotalMinor,
      discountMinor: totals.discountMinor + item.discountMinor,
      vatMinor: totals.vatMinor + item.vatMinor,
      totalMinor: totals.totalMinor + item.lineTotalMinor,
    }),
    {
      subtotalMinor: 0,
      discountMinor: 0,
      vatMinor: 0,
      totalMinor: 0,
    },
  );
}
