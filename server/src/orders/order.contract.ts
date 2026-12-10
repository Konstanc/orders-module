import type { CountryCode } from '../common/country.contract.js';
import type { Category } from '../products/product.contract.js';
import type { CustomerCurrency } from '../customers/customer.contract.js';

/**
 * Canonical shapes for the orders API.
 *
 * This file must stay free of runtime dependencies: the client imports it
 * type-only (`import type`) so both sides share one contract without pulling
 * server code into the browser bundle.
 */
export type OrderStatus =
  | 'awaiting_payment'
  | 'confirmed'
  | 'expired'
  | 'refunded';

export type PaymentStatus =
  | 'pending'
  | 'failed'
  | 'paid'
  | 'expired'
  | 'refunded';

export type EmailStatus = 'pending' | 'sent' | 'failed';

export type OrderCoupon = {
  code: string;
  discountPercentage: number;
} | null;

export type OrderActions = {
  canPay: boolean;
  canRefund: boolean;
};

export type OrderItem = {
  productId: string | null;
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

export type Order = {
  id: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  deliveryCountry: CountryCode;
  currency: CustomerCurrency;
  items: OrderItem[];
  subtotalMinor: number;
  discountMinor: number;
  vatMinor: number;
  totalMinor: number;
  vatRatePercent: number;
  coupon: OrderCoupon;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  paidAt: string | null;
  refundedAt: string | null;
  refundAmountMinor: number | null;
  availableActions: OrderActions;
};

export type OrderSummary = {
  id: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  deliveryCountry: CountryCode;
  currency: CustomerCurrency;
  /** Total units in the order (sum of item quantities), not the number of lines. */
  unitCount: number;
  totalMinor: number;
  createdAt: string;
  expiresAt: string;
};

export type OrderStatusResponse = {
  id: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  expiresAt: string;
  paidAt: string | null;
  refundedAt: string | null;
  availableActions: OrderActions;
};

export type CreateOrderItemRequest = {
  productId: string;
  quantity: number;
};

export type CreateOrderRequest = {
  country: CountryCode;
  items: CreateOrderItemRequest[];
  couponCode?: string;
};

export type SimulatePaymentRequest = {
  outcome: 'success' | 'failure';
};
