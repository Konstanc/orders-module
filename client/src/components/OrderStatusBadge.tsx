import type {
  OrderStatus,
  PaymentStatus,
} from '../../../server/src/orders/order.contract'
import {
  getOrderStatusLabel,
  getPaymentStatusLabel,
} from '../lib/orders'

type BadgeStatus = OrderStatus | PaymentStatus

type OrderStatusBadgeProps = {
  status: BadgeStatus
  /** Which set of labels the status belongs to when the values overlap. */
  kind?: 'order' | 'payment'
}

const toneByStatus: Record<BadgeStatus, string> = {
  awaiting_payment: 'bg-amber-50 text-amber-800 ring-amber-200',
  pending: 'bg-amber-50 text-amber-800 ring-amber-200',
  confirmed: 'bg-green-50 text-green-800 ring-green-200',
  paid: 'bg-green-50 text-green-800 ring-green-200',
  failed: 'bg-red-50 text-red-800 ring-red-200',
  expired: 'bg-gray-100 text-gray-600 ring-gray-200',
  refunded: 'bg-blue-50 text-blue-800 ring-blue-200',
}

const paymentOnlyStatuses: readonly PaymentStatus[] = [
  'pending',
  'failed',
  'paid',
]

function getBadgeLabel(
  status: BadgeStatus,
  kind: 'order' | 'payment' | undefined,
): string {
  if (
    kind === 'payment' ||
    (kind === undefined &&
      paymentOnlyStatuses.includes(status as PaymentStatus))
  ) {
    return getPaymentStatusLabel(status as PaymentStatus)
  }

  return getOrderStatusLabel(status as OrderStatus)
}

function OrderStatusBadge({ status, kind }: OrderStatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-sm px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${toneByStatus[status]}`}
    >
      {getBadgeLabel(status, kind)}
    </span>
  )
}

export default OrderStatusBadge
