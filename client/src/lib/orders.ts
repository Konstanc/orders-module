import type {
  CreateOrderItemRequest,
  Order,
  OrderStatus,
  PaymentStatus,
} from '../../../server/src/orders/order.contract'
import type { CartItem } from './cart'
import { getCountry, type CountryCode } from './countries'
import { getPriceMinorForCountry } from './products'

/**
 * Builds the create-order request lines from the cart. Lines without a price
 * in the selected country cannot be ordered there, so they are left out; the
 * server still revalidates every line against current catalogue data.
 */
export function buildCreateOrderItems(
  items: readonly CartItem[],
  country: CountryCode,
): CreateOrderItemRequest[] {
  return items
    .filter((item) => getPriceMinorForCountry(item, country) !== null)
    .map((item) => ({ productId: item.productId, quantity: item.quantity }))
}

const orderStatusLabels: Record<OrderStatus, string> = {
  awaiting_payment: 'Awaiting payment',
  confirmed: 'Confirmed',
  expired: 'Expired',
  refunded: 'Refunded',
}

const paymentStatusLabels: Record<PaymentStatus, string> = {
  pending: 'Pending',
  failed: 'Failed',
  paid: 'Paid',
  expired: 'Expired',
  refunded: 'Refunded',
}

export function getOrderStatusLabel(status: OrderStatus): string {
  return orderStatusLabels[status]
}

export function getPaymentStatusLabel(status: PaymentStatus): string {
  return paymentStatusLabels[status]
}

/** Short human-readable reference for an order UUID. */
export function getShortOrderReference(orderId: string): string {
  return `#${orderId.slice(0, 8).toUpperCase()}`
}

/**
 * Time left until the payment deadline. The countdown is display-only: the
 * server decides whether payment is still allowed using the database clock.
 */
export function getRemainingTime(
  expiresAt: string,
  now: Date | number = new Date(),
): { label: string; expired: boolean } {
  const expiresAtMs = new Date(expiresAt).getTime()
  const nowMs = typeof now === 'number' ? now : now.getTime()
  const remainingMs = expiresAtMs - nowMs

  if (!Number.isFinite(expiresAtMs)) {
    return { label: 'Unknown', expired: false }
  }

  if (remainingMs <= 0) {
    return { label: 'Expired', expired: true }
  }

  // Round up so the countdown does not show zero while time is still left.
  const totalSeconds = Math.ceil(remainingMs / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60

  return {
    label: `${minutes}m ${seconds.toString().padStart(2, '0')}s`,
    expired: false,
  }
}

/** Formats an order timestamp in the locale of its delivery country. */
export function formatOrderDate(
  order: Pick<Order, 'deliveryCountry'>,
  value: string,
): string {
  return new Intl.DateTimeFormat(getCountry(order.deliveryCountry).locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

const orderAmountFormatters = new Map<string, Intl.NumberFormat>()

/**
 * Formats an order amount with the order's own country and currency snapshot.
 * The header's currently selected country must never affect a historical order.
 */
export function formatOrderAmount(
  order: Pick<Order, 'deliveryCountry' | 'currency'>,
  amountMinor: number,
): string {
  const locale = getCountry(order.deliveryCountry).locale
  const key = `${locale}:${order.currency}`
  let formatter = orderAmountFormatters.get(key)

  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: order.currency,
    })
    orderAmountFormatters.set(key, formatter)
  }

  return formatter.format(amountMinor / 100)
}
