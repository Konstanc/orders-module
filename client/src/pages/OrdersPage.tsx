import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import type { Customer } from '../api/customers'
import {
  fetchOrders,
  OrdersApiError,
  type OrderSummary,
} from '../api/orders'
import OrderStatusBadge from '../components/OrderStatusBadge'
import {
  formatOrderAmount,
  formatOrderDate,
  getShortOrderReference,
} from '../lib/orders'

type OrdersPageProps = {
  customer: Customer | null
  onSignIn: () => void
}

function getUnitCountLabel(unitCount: number): string {
  return `${unitCount} ${unitCount === 1 ? 'item' : 'items'}`
}

function OrderRow({ order }: { order: OrderSummary }) {
  return (
    <li className="border-b border-gray-100 last:border-b-0">
      <Link
        to={`/orders/${order.id}`}
        className="flex flex-col gap-3 px-4 py-4 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gray-900 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-900">
            {getShortOrderReference(order.id)}
          </p>
          <p className="mt-0.5 text-xs text-gray-500">
            <time dateTime={order.createdAt}>
              {formatOrderDate(order, order.createdAt)}
            </time>
            {' · '}
            {getUnitCountLabel(order.unitCount)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
          <OrderStatusBadge status={order.status} />
          <OrderStatusBadge
            status={order.paymentStatus}
            kind="payment"
          />
          <span className="ml-1 text-sm font-semibold tabular-nums text-gray-900">
            {formatOrderAmount(order, order.totalMinor)}
          </span>
        </div>
      </Link>
    </li>
  )
}

function OrdersPage({ customer, onSignIn }: OrdersPageProps) {
  const email = customer?.email ?? ''
  const { data: orders, isPending, isError, error, refetch } = useQuery({
    queryKey: ['orders', email],
    queryFn: ({ signal }) => fetchOrders(email, { signal }),
    enabled: customer !== null,
  })

  if (customer === null) {
    return (
      <section>
        <h1 className="text-xl font-semibold tracking-tight text-gray-900">
          Orders
        </h1>
        <div className="mt-4 rounded border border-gray-200 bg-white p-8 text-center">
          <p className="text-sm text-gray-500">
            Sign in to view your orders.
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

  const unauthorized =
    isError && error instanceof OrdersApiError && error.status === 401

  return (
    <section aria-busy={isPending}>
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-gray-900">
            Orders
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Orders placed by {customer.email}.
          </p>
        </div>
        {orders && orders.length > 0 && (
          <span className="text-sm text-gray-500">
            {orders.length} {orders.length === 1 ? 'order' : 'orders'}
          </span>
        )}
      </div>

      {isPending && (
        <p role="status" className="text-sm text-gray-500">
          Loading orders…
        </p>
      )}

      {isError && (
        <div
          role="alert"
          className="rounded border border-red-200 bg-red-50 p-5"
        >
          <p className="text-sm font-medium text-red-800">
            {unauthorized
              ? 'Sign in to view your orders.'
              : 'Could not load your orders.'}
          </p>
          {!unauthorized && error && (
            <p className="mt-1 text-sm text-red-700">{error.message}</p>
          )}
          {unauthorized ? (
            <button
              type="button"
              onClick={onSignIn}
              className="mt-3 rounded-sm bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-700"
            >
              Sign in
            </button>
          ) : (
            <button
              type="button"
              onClick={() => refetch()}
              className="mt-3 rounded-sm bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-700"
            >
              Try again
            </button>
          )}
        </div>
      )}

      {orders && orders.length === 0 && (
        <div className="rounded border border-gray-200 bg-white p-8 text-center">
          <p className="text-sm text-gray-500">
            You have not placed any orders yet.
          </p>
          <Link
            to="/products"
            className="mt-3 inline-block rounded-sm bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-700"
          >
            Start shopping
          </Link>
        </div>
      )}

      {orders && orders.length > 0 && (
        <ul className="overflow-hidden rounded border border-gray-200 bg-white">
          {orders.map((order) => (
            <OrderRow key={order.id} order={order} />
          ))}
        </ul>
      )}
    </section>
  )
}

export default OrdersPage
