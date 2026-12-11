import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Customer } from '../api/customers'
import {
  fetchOrder,
  fetchOrderStatus,
  requestRefund,
  simulatePayment,
  type Order,
  type OrderStatusResponse,
} from '../api/orders'
import OrderDetailPage from './OrderDetailPage'

vi.mock('../api/orders', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/orders')>()

  return {
    ...actual,
    fetchOrder: vi.fn(),
    fetchOrderStatus: vi.fn(),
    requestRefund: vi.fn(),
    simulatePayment: vi.fn(),
  }
})

const customer: Customer = {
  id: 'customer-1',
  name: 'Frank Herbert',
  email: 'frank.herbert@dune.com',
  deliveryCountry: 'GB',
  orderCurrency: 'GBP',
  completedOrdersCount: 2,
  abandonedOrdersCount: 3,
  discountCoupons: [],
}

const awaitingOrder: Order = {
  id: '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e01',
  status: 'awaiting_payment',
  paymentStatus: 'pending',
  deliveryCountry: 'GB',
  currency: 'GBP',
  items: [
    {
      productId: '1',
      name: 'Aurora Smart Speaker',
      category: 'electronics',
      quantity: 2,
      unitPriceMinor: 7_999,
      lineSubtotalMinor: 15_998,
      discountMinor: 0,
      vatRatePercent: 20,
      vatMinor: 3_200,
      lineTotalMinor: 19_198,
    },
  ],
  subtotalMinor: 15_998,
  discountMinor: 0,
  vatMinor: 3_200,
  totalMinor: 19_198,
  vatRatePercent: 20,
  coupon: null,
  createdAt: '2026-12-11T10:00:00.000Z',
  updatedAt: '2026-12-11T10:00:00.000Z',
  expiresAt: '2026-12-11T10:10:00.000Z',
  paidAt: null,
  refundedAt: null,
  refundAmountMinor: null,
  availableActions: { canPay: true, canRefund: false },
}

const paidOrder: Order = {
  ...awaitingOrder,
  status: 'confirmed',
  paymentStatus: 'paid',
  paidAt: '2026-12-11T10:02:00.000Z',
  availableActions: { canPay: false, canRefund: true },
}

const refundedOrder: Order = {
  ...paidOrder,
  status: 'refunded',
  paymentStatus: 'refunded',
  refundedAt: '2026-12-11T10:05:00.000Z',
  refundAmountMinor: paidOrder.totalMinor,
  availableActions: { canPay: false, canRefund: false },
}

const expiredOrder: Order = {
  ...awaitingOrder,
  status: 'expired',
  paymentStatus: 'expired',
  availableActions: { canPay: false, canRefund: false },
}

function statusFor(order: Order): OrderStatusResponse {
  return {
    id: order.id,
    status: order.status,
    paymentStatus: order.paymentStatus,
    expiresAt: order.expiresAt,
    paidAt: order.paidAt,
    refundedAt: order.refundedAt,
    availableActions: order.availableActions,
  }
}

function renderPage(order: Order = awaitingOrder) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  const onSignIn = vi.fn()

  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/orders/${order.id}`]}>
        <Routes>
          <Route
            path="/orders/:orderId"
            element={
              <OrderDetailPage customer={customer} onSignIn={onSignIn} />
            }
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )

  return { onSignIn }
}

let currentOrder: Order

beforeEach(() => {
  currentOrder = awaitingOrder
  vi.mocked(fetchOrder).mockReset()
  vi.mocked(fetchOrderStatus).mockReset()
  vi.mocked(requestRefund).mockReset()
  vi.mocked(simulatePayment).mockReset()

  vi.mocked(fetchOrder).mockImplementation(async () => currentOrder)
  vi.mocked(fetchOrderStatus).mockImplementation(async () =>
    statusFor(currentOrder),
  )
  vi.mocked(simulatePayment).mockImplementation(
    async (_email, _orderId, outcome) => {
      currentOrder =
        outcome === 'success'
          ? paidOrder
          : {
              ...awaitingOrder,
              paymentStatus: 'failed',
            }
      return currentOrder
    },
  )
  vi.mocked(requestRefund).mockImplementation(async () => {
    currentOrder = refundedOrder
    return currentOrder
  })
})

describe('OrderDetailPage', () => {
  it('shows the snapshot items, totals, countdown and payment actions', async () => {
    renderPage()

    expect(
      await screen.findByRole('heading', { name: '#9F1D7C1E' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Aurora Smart Speaker')).toBeInTheDocument()
    expect(screen.getByText('£79.99')).toBeInTheDocument()
    expect(screen.getByTestId('order-total')).toHaveTextContent('£191.98')
    expect(screen.getByTestId('order-countdown')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Pay now (simulate success)' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Simulate failed payment' }),
    ).toBeInTheDocument()
  })

  it('shows the payment-window-closed state when canPay is false', async () => {
    currentOrder = {
      ...awaitingOrder,
      availableActions: { canPay: false, canRefund: false },
    }
    renderPage(currentOrder)

    expect(
      await screen.findByText(
        'The payment window for this order has closed.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Pay now (simulate success)' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Simulate failed payment' }),
    ).not.toBeInTheDocument()
  })

  it('simulates a successful payment and offers a refund', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('button', {
        name: 'Pay now (simulate success)',
      }),
    )

    expect(
      await screen.findByRole('button', { name: 'Request full refund' }),
    ).toBeInTheDocument()
    expect(simulatePayment).toHaveBeenCalledWith(
      customer.email,
      awaitingOrder.id,
      'success',
    )
    expect(
      screen.queryByRole('button', { name: 'Pay now (simulate success)' }),
    ).not.toBeInTheDocument()
  })

  it('shows a retryable state after a simulated failure', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(
      await screen.findByRole('button', {
        name: 'Simulate failed payment',
      }),
    )

    expect(
      await screen.findByText(
        'The simulated payment failed. You can try again.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Pay now (simulate success)' }),
    ).toBeInTheDocument()
    expect(simulatePayment).toHaveBeenCalledWith(
      customer.email,
      awaitingOrder.id,
      'failure',
    )
  })

  it('refunds a paid order after confirmation', async () => {
    const user = userEvent.setup()
    currentOrder = paidOrder
    renderPage(paidOrder)

    await user.click(
      await screen.findByRole('button', { name: 'Request full refund' }),
    )

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByTestId('refund-amount')).toHaveTextContent(
      '£191.98',
    )

    await user.click(
      within(dialog).getByRole('button', { name: 'Request refund' }),
    )

    expect(
      await screen.findByText('This order was refunded.'),
    ).toBeInTheDocument()
    expect(requestRefund).toHaveBeenCalledWith(customer.email, paidOrder.id)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('uses the order currency even when the header country differs', async () => {
    currentOrder = {
      ...awaitingOrder,
      deliveryCountry: 'IE',
      currency: 'EUR',
      availableActions: { canPay: false, canRefund: false },
    }
    renderPage(currentOrder)

    expect(await screen.findByTestId('order-total')).toHaveTextContent(
      '€191.98',
    )
  })

  it('refetches the detail when a status poll reports expiry', async () => {
    let detailCalls = 0
    vi.mocked(fetchOrder).mockImplementation(async () => {
      detailCalls += 1
      return detailCalls === 1 ? awaitingOrder : expiredOrder
    })
    vi.mocked(fetchOrderStatus).mockResolvedValue(statusFor(expiredOrder))

    renderPage()

    expect(
      await screen.findByText('This order expired.'),
    ).toBeInTheDocument()
  })
})
