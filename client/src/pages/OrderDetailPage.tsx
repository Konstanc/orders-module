import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useParams } from 'react-router-dom'
import type { Customer } from '../api/customers'
import {
  fetchOrder,
  fetchOrderStatus,
  OrdersApiError,
  requestRefund,
  simulatePayment,
  type Order,
  type SimulatePaymentRequest,
} from '../api/orders'
import OrderStatusBadge from '../components/OrderStatusBadge'
import RefundDialog from '../components/RefundDialog'
import { getCountryName } from '../lib/countries'
import {
  formatOrderAmount,
  formatOrderDate,
  getRemainingTime,
  getShortOrderReference,
} from '../lib/orders'

type OrderDetailPageProps = {
  customer: Customer | null
  onSignIn: () => void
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

function getActionErrorMessage(error: unknown): string {
  if (error instanceof OrdersApiError) {
    return error.message
  }

  return error instanceof Error
    ? error.message
    : 'Could not update the order. Please try again.'
}

function OrderDetailPage({ customer, onSignIn }: OrderDetailPageProps) {
  const { orderId = '' } = useParams<{ orderId: string }>()
  const location = useLocation()
  const queryClient = useQueryClient()
  const email = customer?.email ?? ''
  const navigationOrder = getOrderFromNavigationState(
    location.state,
    email,
    orderId,
  )
  const [now, setNow] = useState(() => new Date())
  const [isRefundDialogOpen, setIsRefundDialogOpen] = useState(false)
  const [paymentNotice, setPaymentNotice] = useState<string | null>(null)
  const lastStatusSignatureRef = useRef<string | null>(null)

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

  const { data: status } = useQuery({
    queryKey: ['order-status', email, orderId],
    queryFn: ({ signal }) => fetchOrderStatus(email, orderId, { signal }),
    enabled: customer !== null && orderId !== '' && order !== undefined,
    // Poll only while the server says payment is still possible. The countdown
    // is display-only; the status response is authoritative.
    refetchInterval: (query) =>
      query.state.data?.availableActions.canPay ? 5_000 : false,
  })

  const paymentMutation = useMutation({
    mutationFn: (outcome: SimulatePaymentRequest['outcome']) =>
      simulatePayment(email, orderId, outcome),
    onMutate: () => {
      setPaymentNotice(null)
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(['order', email, orderId], updated)
      void queryClient.invalidateQueries({
        queryKey: ['order-status', email, orderId],
      })
      void queryClient.invalidateQueries({ queryKey: ['orders', email] })
      setPaymentNotice(
        updated.paymentStatus === 'paid'
          ? 'The simulated payment succeeded.'
          : 'The simulated payment failed. You can try again.',
      )
    },
  })

  const refundMutation = useMutation({
    mutationFn: () => requestRefund(email, orderId),
    onSuccess: (updated) => {
      queryClient.setQueryData(['order', email, orderId], updated)
      void queryClient.invalidateQueries({
        queryKey: ['order-status', email, orderId],
      })
      void queryClient.invalidateQueries({ queryKey: ['orders', email] })
      setIsRefundDialogOpen(false)
    },
  })

  // Keep the countdown ticking while the order still has a payment window.
  const orderStatus = order?.status

  useEffect(() => {
    if (orderStatus !== 'awaiting_payment') {
      return
    }

    const timer = window.setInterval(() => setNow(new Date()), 1_000)
    return () => window.clearInterval(timer)
  }, [orderStatus])

  // A status poll can discover an expiry sweep or a payment made elsewhere
  // before the detail query is refetched. Reflect the change immediately.
  useEffect(() => {
    if (!status || !order) {
      return
    }

    // Acting on the same poll result more than once can cause a refetch loop
    // if a temporarily stale detail response disagrees with the status.
    const signature = [
      status.status,
      status.paymentStatus,
      status.paidAt,
      status.refundedAt,
      status.availableActions.canPay,
      status.availableActions.canRefund,
    ].join('|')

    if (lastStatusSignatureRef.current === signature) {
      return
    }

    lastStatusSignatureRef.current = signature

    const statusChanged =
      status.status !== order.status ||
      status.paymentStatus !== order.paymentStatus
    const actionsChanged =
      status.availableActions.canPay !== order.availableActions.canPay ||
      status.availableActions.canRefund !== order.availableActions.canRefund
    const timestampsChanged =
      status.paidAt !== order.paidAt || status.refundedAt !== order.refundedAt

    if (!statusChanged && !actionsChanged && !timestampsChanged) {
      return
    }

    if (statusChanged) {
      // Let the detail endpoint supply the full new state rather than copying a
      // possibly older poll response over a fresh payment/refund result.
      void queryClient.invalidateQueries({
        queryKey: ['order', email, orderId],
      })
      void queryClient.invalidateQueries({ queryKey: ['orders', email] })
      return
    }

    queryClient.setQueryData<Order>(
      ['order', email, orderId],
      (current) =>
        current
          ? {
              ...current,
              paidAt: status.paidAt,
              refundedAt: status.refundedAt,
              availableActions: status.availableActions,
            }
          : current,
    )
  }, [status, order, email, orderId, queryClient])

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

  const remaining = getRemainingTime(order.expiresAt, now)
  // availableActions is computed by the server with the database clock. If it
  // says payment is closed, a later status poll must win over stale detail data.
  const canPay =
    order.availableActions.canPay &&
    (status?.availableActions.canPay ?? true)
  const canRefund = order.availableActions.canRefund
  const paymentError = paymentMutation.isError
    ? getActionErrorMessage(paymentMutation.error)
    : null
  const refundError = refundMutation.isError
    ? getActionErrorMessage(refundMutation.error)
    : null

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
          <OrderStatusBadge status={order.status} />
          <OrderStatusBadge
            status={order.paymentStatus}
            kind="payment"
          />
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
        {order.status === 'awaiting_payment' && (
          <div className="flex items-center justify-between gap-3 sm:justify-start">
            <dt className="text-gray-600">Time remaining</dt>
            <dd
              data-testid="order-countdown"
              className={`font-medium tabular-nums ${
                canPay ? 'text-gray-900' : 'text-red-700'
              }`}
            >
              {canPay ? remaining.label : 'Payment window closed'}
            </dd>
          </div>
        )}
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

      {order.status === 'awaiting_payment' && canPay && (
        <section
          aria-labelledby="payment-heading"
          className="mt-6 rounded border border-gray-200 bg-white p-4"
        >
          <h2
            id="payment-heading"
            className="text-base font-semibold tracking-tight text-gray-900"
          >
            Payment
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            This is a simulated payment. Payment window closes in{' '}
            {remaining.label}.
          </p>

          {paymentNotice && !paymentError && (
            <p role="status" className="mt-2 text-sm text-gray-700">
              {paymentNotice}
            </p>
          )}

          {paymentError && (
            <p role="alert" className="mt-2 text-sm text-red-700">
              {paymentError}
            </p>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => paymentMutation.mutate('success')}
              disabled={paymentMutation.isPending}
              className="rounded-sm bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {paymentMutation.isPending &&
              paymentMutation.variables === 'success'
                ? 'Processing payment…'
                : 'Pay now (simulate success)'}
            </button>
            <button
              type="button"
              onClick={() => paymentMutation.mutate('failure')}
              disabled={paymentMutation.isPending}
              className="rounded-sm border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {paymentMutation.isPending &&
              paymentMutation.variables === 'failure'
                ? 'Simulating failure…'
                : 'Simulate failed payment'}
            </button>
          </div>
        </section>
      )}

      {order.status === 'awaiting_payment' && !canPay && (
        <div
          role="status"
          className="mt-6 rounded border border-gray-200 bg-gray-50 p-4"
        >
          <p className="text-sm font-medium text-gray-900">
            The payment window for this order has closed.
          </p>
          <p className="mt-1 text-sm text-gray-600">
            It will be marked as expired shortly. No payment was taken.
          </p>
        </div>
      )}

      {order.status === 'expired' && (
        <div
          role="status"
          className="mt-6 rounded border border-gray-200 bg-gray-50 p-4"
        >
          <p className="text-sm font-medium text-gray-900">
            This order expired.
          </p>
          <p className="mt-1 text-sm text-gray-600">
            The payment window closed on{' '}
            {formatOrderDate(order, order.expiresAt)}. No payment was taken.
          </p>
        </div>
      )}

      {order.status === 'confirmed' && canRefund && (
        <section
          aria-labelledby="refund-heading"
          className="mt-6 rounded border border-gray-200 bg-white p-4"
        >
          <h2
            id="refund-heading"
            className="text-base font-semibold tracking-tight text-gray-900"
          >
            Refund
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            Request a full refund for this order. The refund is simulated.
          </p>
          {refundError && !isRefundDialogOpen && (
            <p role="alert" className="mt-2 text-sm text-red-700">
              {refundError}
            </p>
          )}
          <button
            type="button"
            onClick={() => setIsRefundDialogOpen(true)}
            disabled={refundMutation.isPending}
            className="mt-3 rounded-sm border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Request full refund
          </button>
        </section>
      )}

      {order.status === 'refunded' && (
        <div
          role="status"
          className="mt-6 rounded border border-blue-200 bg-blue-50 p-4"
        >
          <p className="text-sm font-medium text-blue-900">
            This order was refunded.
          </p>
          <p className="mt-1 text-sm text-blue-800">
            {order.refundAmountMinor === null
              ? 'The full order amount was refunded.'
              : `${formatOrderAmount(order, order.refundAmountMinor)} was refunded`}
            {order.refundedAt
              ? ` on ${formatOrderDate(order, order.refundedAt)}.`
              : '.'}
          </p>
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <Link
            to="/orders"
            className="rounded-sm border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50"
          >
            Back to orders
          </Link>
          <Link
            to="/products"
            className="rounded-sm border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50"
          >
            Continue shopping
          </Link>
        </div>
        <p className="text-xs text-gray-500">
          Amounts shown are the amounts recorded on the order.
        </p>
      </div>

      {isRefundDialogOpen && (
        <RefundDialog
          order={order}
          onClose={() => {
            if (!refundMutation.isPending) {
              setIsRefundDialogOpen(false)
              refundMutation.reset()
            }
          }}
          onConfirm={() => refundMutation.mutate()}
          isSubmitting={refundMutation.isPending}
          error={refundError}
        />
      )}
    </section>
  )
}

export default OrderDetailPage
