import { useQuery } from '@tanstack/react-query'
import { Link, useLocation, useParams } from 'react-router-dom'
import type { Customer } from '../api/customers'
import { fetchOrder, OrdersApiError, type Order } from '../api/orders'
import { getCountry, getCountryName } from '../lib/countries'
import {
  formatOrderAmount,
  getOrderStatusLabel,
  getPaymentStatusLabel,
  getShortOrderReference,
} from '../lib/orders'

type OrderDetailPageProps = {
  customer: Customer | null
  onSignIn: () => void
}

function formatOrderDate(order: Order, value: string): string {
  return new Intl.DateTimeFormat(getCountry(order.deliveryCountry).locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

/**
 * The order passed through router state is only trusted when it belongs to the
 * signed-in customer and the order in the URL. This stops a later sign-in as a
 * different customer from seeing the previous customer's cached order.
 */
function getOrderFromNavigationState(
  state: unknown,
  email: string,
  orderId: string,
): Order | undefined {
  if (typeof state !== 'object' || state === null || !('order' in state)) {
    return undefined
  }

  const navigation = state as {
    order?: Order
    customerEmail?: string
  }

  return navigation.customerEmail === email &&
    navigation.order?.id === orderId
    ? navigation.order
    : undefined
}

function OrderDetailPage({ customer, onSignIn }: OrderDetailPageProps) {
  const { orderId = '' } = useParams<{ orderId: string }>()
  const location = useLocation()
  const email = customer?.email ?? ''
  const navigationOrder = getOrderFromNavigationState(
    location.state,
    email,
    orderId,
  )
  const {
    data: order,
    isPending,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['order', email, orderId],
    queryFn: ({ signal }) => fetchOrder(email, orderId, { signal }),
    enabled: customer !== null && orderId !== '',
    // The placement response is authoritative for this visit; a direct visit
    // loads it from the API instead.
    initialData: navigationOrder,
    staleTime: 30_000,
  })

  if (customer === null) {
    return (
      <section>
        <h1 className="text-xl font-semibold tracking-tight text-gray-900">
          Order details
        </h1>
        <div className="mt-4 rounded border border-gray-200 bg-white p-8 text-center">
          <p className="text-sm text-gray-500">
            Sign in to view this order.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="mt-3 rounded-sm bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-700"
          >
            Sign in
          </button>
        </div>
      </section>
    )
  }

  if (!order) {
    if (isPending) {
      return (
        <section aria-busy="true">
          <p role="status" className="text-sm text-gray-500">
            Loading order…
          </p>
        </section>
      )
    }

    const notFound =
      isError && error instanceof OrdersApiError && error.status === 404

    return (
      <section>
        <div
          role="alert"
          className="rounded border border-red-200 bg-red-50 p-5"
        >
          <p className="text-sm font-medium text-red-800">
            {notFound ? 'Order not found.' : 'Could not load this order.'}
          </p>
          {!notFound && error && (
            <p className="mt-1 text-sm text-red-700">{error.message}</p>
          )}
          {!notFound && (
            <button
              type="button"
              onClick={() => refetch()}
              className="mt-3 rounded-sm bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-700"
            >
              Try again
            </button>
          )}
        </div>
      </section>
    )
  }

  return (
    <section>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium tracking-wide text-gray-500 uppercase">
            Order
          </p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-gray-900">
            {getShortOrderReference(order.id)}
          </h1>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span className="rounded-sm bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">
            {getOrderStatusLabel(order.status)}
          </span>
          <span className="rounded-sm bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">
            Payment: {getPaymentStatusLabel(order.paymentStatus)}
          </span>
        </div>
      </div>

      <dl className="mt-4 grid gap-2 rounded border border-gray-200 bg-white p-4 text-sm sm:grid-cols-2">
        <div className="flex items-center justify-between gap-3 sm:justify-start">
          <dt className="text-gray-600">Delivery country</dt>
          <dd className="font-medium text-gray-900">
            {getCountryName(order.deliveryCountry)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-3 sm:justify-start">
          <dt className="text-gray-600">Currency</dt>
          <dd className="font-medium text-gray-900">{order.currency}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 sm:justify-start">
          <dt className="text-gray-600">Placed</dt>
          <dd className="font-medium text-gray-900">
            {formatOrderDate(order, order.createdAt)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-3 sm:justify-start">
          <dt className="text-gray-600">
            {order.refundedAt
              ? 'Refunded'
              : order.paidAt
                ? 'Paid'
                : 'Payment due by'}
          </dt>
          <dd className="font-medium text-gray-900">
            {formatOrderDate(
              order,
              order.refundedAt ?? order.paidAt ?? order.expiresAt,
            )}
          </dd>
        </div>
      </dl>

      <div className="mt-6 overflow-x-auto rounded border border-gray-200 bg-white">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 text-xs tracking-wide text-gray-500 uppercase">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">
                Product
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Qty
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Unit price
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Subtotal
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Discount
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                VAT
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Line total
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {order.items.map((item, index) => (
              <tr key={`${item.productId ?? item.name}-${index}`}>
                <td className="px-3 py-2 font-medium text-gray-900">
                  {item.name}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-gray-700">
                  {item.quantity}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-gray-700">
                  {formatOrderAmount(order, item.unitPriceMinor)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-gray-700">
                  {formatOrderAmount(order, item.lineSubtotalMinor)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-gray-700">
                  {item.discountMinor > 0
                    ? formatOrderAmount(order, item.discountMinor)
                    : '—'}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-gray-700">
                  {formatOrderAmount(order, item.vatMinor)}
                </td>
                <td className="px-3 py-2 text-right font-medium tabular-nums text-gray-900">
                  {formatOrderAmount(order, item.lineTotalMinor)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dl className="mt-4 ml-auto max-w-sm space-y-1 text-sm">
        <div className="flex items-center justify-between gap-4">
          <dt className="text-gray-600">Subtotal</dt>
          <dd className="font-medium tabular-nums text-gray-900">
            {formatOrderAmount(order, order.subtotalMinor)}
          </dd>
        </div>
        {order.discountMinor > 0 && (
          <div className="flex items-center justify-between gap-4">
            <dt className="text-gray-600">
              Discount
              {order.coupon
                ? ` (${order.coupon.code}, ${order.coupon.discountPercentage}%)`
                : ''}
            </dt>
            <dd className="font-medium tabular-nums text-green-700">
              {formatOrderAmount(order, -order.discountMinor)}
            </dd>
          </div>
        )}
        <div className="flex items-center justify-between gap-4">
          <dt className="text-gray-600">VAT ({order.vatRatePercent}%)</dt>
          <dd className="font-medium tabular-nums text-gray-900">
            {formatOrderAmount(order, order.vatMinor)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-gray-200 pt-2">
          <dt className="text-sm font-semibold text-gray-900">Total</dt>
          <dd
            data-testid="order-total"
            className="text-base font-semibold tabular-nums text-gray-900"
          >
            {formatOrderAmount(order, order.totalMinor)}
          </dd>
        </div>
      </dl>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/products"
          className="rounded-sm border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50"
        >
          Continue shopping
        </Link>
        <p className="text-xs text-gray-500">
          Amounts shown are the amounts recorded on the order.
        </p>
      </div>
    </section>
  )
}

export default OrderDetailPage
