import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Customer } from '../api/customers'
import {
  fetchOrders,
  OrdersApiError,
  type OrderSummary,
} from '../api/orders'
import OrdersPage from './OrdersPage'

vi.mock('../api/orders', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/orders')>()

  return {
    ...actual,
    fetchOrders: vi.fn(),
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

const order: OrderSummary = {
  id: '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e01',
  status: 'confirmed',
  paymentStatus: 'paid',
  deliveryCountry: 'GB',
  currency: 'GBP',
  unitCount: 3,
  totalMinor: 12_345,
  createdAt: '2026-12-11T10:00:00.000Z',
  expiresAt: '2026-12-11T10:10:00.000Z',
}

function renderPage(signedInCustomer: Customer | null = customer) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  const onSignIn = vi.fn()

  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <OrdersPage customer={signedInCustomer} onSignIn={onSignIn} />
      </MemoryRouter>
    </QueryClientProvider>,
  )

  return { onSignIn }
}

beforeEach(() => {
  vi.mocked(fetchOrders).mockReset()
})

describe('OrdersPage', () => {
  it('asks a signed out customer to sign in', async () => {
    const user = userEvent.setup()
    const { onSignIn } = renderPage(null)

    expect(
      screen.getByText('Sign in to view your orders.'),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(onSignIn).toHaveBeenCalledTimes(1)
    expect(fetchOrders).not.toHaveBeenCalled()
  })

  it('shows order summaries with statuses, units and total', async () => {
    vi.mocked(fetchOrders).mockResolvedValue([order])
    renderPage()

    const link = await screen.findByRole('link', {
      name: /#9F1D7C1E/,
    })

    expect(fetchOrders).toHaveBeenCalledWith(customer.email, {
      signal: expect.any(AbortSignal),
    })
    expect(within(link).getByText('Confirmed')).toBeInTheDocument()
    expect(within(link).getByText('Paid')).toBeInTheDocument()
    expect(within(link).getByText(/3 items/)).toBeInTheDocument()
    expect(within(link).getByText('£123.45')).toBeInTheDocument()
    expect(link).toHaveAttribute('href', `/orders/${order.id}`)
  })

  it('shows an empty state', async () => {
    vi.mocked(fetchOrders).mockResolvedValue([])
    renderPage()

    expect(
      await screen.findByText('You have not placed any orders yet.'),
    ).toBeInTheDocument()
  })

  it('shows an error state and retries', async () => {
    const user = userEvent.setup()
    vi.mocked(fetchOrders)
      .mockRejectedValueOnce(new OrdersApiError(500, 'Orders unavailable'))
      .mockResolvedValueOnce([])
    renderPage()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load your orders.',
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Orders unavailable')

    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(
      await screen.findByText('You have not placed any orders yet.'),
    ).toBeInTheDocument()
  })

  it('asks for sign in again when the identity is rejected', async () => {
    vi.mocked(fetchOrders).mockRejectedValue(
      new OrdersApiError(401, 'Unknown customer'),
    )
    const { onSignIn } = renderPage()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sign in to view your orders.',
    )

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(onSignIn).toHaveBeenCalledTimes(1)
  })
})
