import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import {
  CustomerLoginError,
  loginCustomer,
  type Customer,
} from './api/customers'
import {
  createOrder,
  fetchOrder,
  fetchOrders,
  fetchOrderStatus,
  OrdersApiError,
  requestRefund,
  simulatePayment,
  type Order,
} from './api/orders'
import { fetchProducts, type Product } from './api/products'
import { fetchVatRates } from './api/vat'
import { CART_STORAGE_KEY, storeCart, type CartItem } from './lib/cart'
import {
  CUSTOMER_EMAIL_STORAGE_KEY,
  storeCustomerEmail,
} from './lib/session'

vi.mock('./api/products', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./api/products')>()

  return {
    ...actual,
    fetchProducts: vi.fn(),
  }
})

vi.mock('./api/customers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./api/customers')>()

  return {
    ...actual,
    loginCustomer: vi.fn(),
  }
})

vi.mock('./api/vat', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./api/vat')>()

  return {
    ...actual,
    fetchVatRates: vi.fn(),
  }
})

vi.mock('./api/orders', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./api/orders')>()

  return {
    ...actual,
    createOrder: vi.fn(),
    fetchOrder: vi.fn(),
    fetchOrders: vi.fn(),
    fetchOrderStatus: vi.fn(),
    requestRefund: vi.fn(),
    simulatePayment: vi.fn(),
  }
})

const customer: Customer = {
  id: 'customer-1',
  name: 'Arthur Clarke',
  email: 'arthur.clarke@rama.com',
  deliveryCountry: 'IE',
  orderCurrency: 'EUR',
  completedOrdersCount: 0,
  abandonedOrdersCount: 0,
  discountCoupons: [],
}

const orderStatus = {
  id: '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e01',
  status: 'awaiting_payment',
  paymentStatus: 'pending',
  expiresAt: '2026-12-11T10:10:00.000Z',
  paidAt: null,
  refundedAt: null,
  availableActions: { canPay: true, canRefund: false },
} as const

const directOrder: Order = {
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
      quantity: 1,
      unitPriceMinor: 7_999,
      lineSubtotalMinor: 7_999,
      discountMinor: 0,
      vatRatePercent: 20,
      vatMinor: 1_600,
      lineTotalMinor: 9_599,
    },
  ],
  subtotalMinor: 7_999,
  discountMinor: 0,
  vatMinor: 1_600,
  totalMinor: 9_599,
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

function renderApp(initialEntries: string[] = ['/products']) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

async function signIn(
  user: ReturnType<typeof userEvent.setup>,
  asCustomer: Customer = customer,
) {
  await user.click(screen.getByRole('button', { name: 'Sign in' }))
  const signInDialog = screen.getByRole('dialog', { name: 'Sign in' })
  await user.type(
    within(signInDialog).getByLabelText('Email'),
    asCustomer.email,
  )
  await user.click(
    within(signInDialog).getByRole('button', { name: 'Sign in' }),
  )
  await screen.findByText(asCustomer.name)
}

beforeEach(() => {
  vi.mocked(fetchProducts).mockReset().mockResolvedValue([])
  vi.mocked(loginCustomer).mockReset().mockResolvedValue(customer)
  vi.mocked(fetchVatRates)
    .mockReset()
    .mockResolvedValue([
      { country: 'GB', ratePercent: 20 },
      { country: 'IE', ratePercent: 23 },
    ])
  vi.mocked(createOrder).mockReset()
  vi.mocked(fetchOrder).mockReset()
  vi.mocked(fetchOrders).mockReset().mockResolvedValue([])
  vi.mocked(fetchOrderStatus).mockReset().mockResolvedValue(orderStatus)
  vi.mocked(requestRefund).mockReset()
  vi.mocked(simulatePayment).mockReset()
})

describe('App sign in', () => {
  it('shows the customer details and switches to their country after signing in', async () => {
    const user = userEvent.setup()
    renderApp()

    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    const dialog = screen.getByRole('dialog')

    await user.type(
      within(dialog).getByLabelText('Email'),
      customer.email,
    )
    await user.click(within(dialog).getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText(customer.name)).toBeInTheDocument()
    expect(screen.getByText(customer.email)).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Country: Ireland' }),
    ).toBeInTheDocument()
    expect(loginCustomer).toHaveBeenCalledWith(customer.email)
  })

  it('returns to the signed out header after signing out', async () => {
    const user = userEvent.setup()
    renderApp()

    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Email'), customer.email)
    await user.click(within(dialog).getByRole('button', { name: 'Sign in' }))

    await screen.findByText(customer.name)
    await user.click(screen.getByRole('button', { name: 'Sign out' }))

    expect(
      screen.getByRole('button', { name: 'Sign in' }),
    ).toBeInTheDocument()
    expect(screen.queryByText(customer.name)).not.toBeInTheDocument()
  })

  it('returns focus to the sign in button when the dialog is closed', async () => {
    const user = userEvent.setup()
    renderApp()
    const signInButton = screen.getByRole('button', { name: 'Sign in' })

    await user.click(signInButton)
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(signInButton).toHaveFocus()
  })
})

describe('App shopping cart', () => {
  const product: Product = {
    id: '1',
    name: 'Aurora Smart Speaker',
    shortDescription: 'Room-filling smart speaker with voice assistant support.',
    inStock: 10,
    allowSellingWhenOutOfStock: false,
    category: 'electronics',
    prices: { gbpMinor: 7999, eurMinor: 8999 },
  }

  const cartItem: CartItem = {
    productId: '1',
    name: 'Aurora Smart Speaker',
    category: 'electronics',
    prices: { gbpMinor: 7999, eurMinor: 8999 },
    quantity: 1,
    maxQuantity: 10,
  }
  const gbCustomer: Customer = {
    ...customer,
    deliveryCountry: 'GB',
    orderCurrency: 'GBP',
  }
  const placedOrder: Order = {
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
        quantity: 1,
        unitPriceMinor: 7999,
        lineSubtotalMinor: 7999,
        discountMinor: 0,
        vatRatePercent: 20,
        vatMinor: 1600,
        lineTotalMinor: 9599,
      },
    ],
    subtotalMinor: 7999,
    discountMinor: 0,
    vatMinor: 1600,
    totalMinor: 9599,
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

  async function openCartForOrder(
    user: ReturnType<typeof userEvent.setup>,
    itemCount = 1,
  ) {
    await user.click(
      screen.getByRole('button', {
        name: `Shopping cart, ${itemCount} ${itemCount === 1 ? 'item' : 'items'}`,
      }),
    )
    await user.click(
      within(screen.getByRole('dialog', { name: 'Shopping cart' })).getByRole(
        'button',
        { name: 'Place order' },
      ),
    )
  }

  it('adds a product from the list and shows it in the header cart', async () => {
    const user = userEvent.setup()
    vi.mocked(fetchProducts).mockResolvedValue([product])
    renderApp()

    await user.click(
      await screen.findByRole('button', { name: 'Add to cart' }),
    )

    const confirmation = screen.getByRole('dialog', { name: 'Added to cart' })
    expect(confirmation).toHaveTextContent(
      'Aurora Smart Speaker was added to your shopping cart.',
    )
    expect(
      within(confirmation).getByText('Quantity in cart'),
    ).toBeInTheDocument()
    expect(within(confirmation).getByText('1')).toBeInTheDocument()

    const cartButton = screen.getByRole('button', {
      name: 'Shopping cart, 1 item',
    })
    expect(cartButton).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(CART_STORAGE_KEY) ?? '[]')).toEqual([
      {
        productId: '1',
        name: 'Aurora Smart Speaker',
        category: 'electronics',
        prices: { gbpMinor: 7999, eurMinor: 8999 },
        quantity: 1,
        maxQuantity: 10,
      },
    ])

    await user.click(
      within(confirmation).getByRole('button', { name: 'View cart' }),
    )

    const dialog = screen.getByRole('dialog', { name: 'Shopping cart' })
    expect(
      within(dialog).getByText('Aurora Smart Speaker'),
    ).toBeInTheDocument()
    expect(within(dialog).getByTestId('cart-subtotal')).toHaveTextContent(
      '£79.99',
    )
    expect(within(dialog).getByTestId('cart-vat')).toHaveTextContent('£16.00')
    expect(within(dialog).getByTestId('cart-total')).toHaveTextContent(
      '£95.99',
    )
  })

  it('asks a signed out customer to sign in before placing an order', async () => {
    const user = userEvent.setup()
    storeCart([cartItem])
    renderApp()

    await openCartForOrder(user)

    const dialog = screen.getByRole('dialog', { name: 'Sign in' })
    expect(
      within(dialog).getByText('Login to place the order'),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('dialog', { name: 'Shopping cart' }),
    ).not.toBeInTheDocument()

    await user.type(within(dialog).getByLabelText('Email'), customer.email)
    await user.click(within(dialog).getByRole('button', { name: 'Sign in' }))

    await screen.findByText(customer.name)

    const cartDialog = screen.getByRole('dialog', { name: 'Shopping cart' })
    expect(
      within(cartDialog).getByText('Aurora Smart Speaker'),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('dialog', { name: 'Sign in' }),
    ).not.toBeInTheDocument()
  })

  it('returns to the shopping cart when the customer cancels signing in', async () => {
    const user = userEvent.setup()
    storeCart([cartItem])
    renderApp()

    await openCartForOrder(user)

    const dialog = screen.getByRole('dialog', { name: 'Sign in' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    const cartDialog = screen.getByRole('dialog', { name: 'Shopping cart' })
    expect(cartDialog).toBeInTheDocument()
    expect(cartDialog).toHaveFocus()
    expect(
      screen.queryByRole('dialog', { name: 'Sign in' }),
    ).not.toBeInTheDocument()
  })

  it('returns to the shopping cart when the customer dismisses signing in', async () => {
    const user = userEvent.setup()
    storeCart([cartItem])
    renderApp()

    await openCartForOrder(user)

    await user.keyboard('{Escape}')

    expect(
      screen.getByRole('dialog', { name: 'Shopping cart' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('dialog', { name: 'Sign in' }),
    ).not.toBeInTheDocument()

    // The cart the customer was returned to can then be dismissed too.
    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('applies a discount coupon from the signed in customer', async () => {
    const user = userEvent.setup()
    const couponCustomer: Customer = {
      ...customer,
      deliveryCountry: 'GB',
      orderCurrency: 'GBP',
      discountCoupons: [
        { code: 'ALL25', discountPercentage: 25, category: null },
      ],
    }
    vi.mocked(loginCustomer).mockResolvedValueOnce(couponCustomer)
    storeCart([cartItem])
    renderApp()

    await signIn(user, couponCustomer)

    await user.click(
      screen.getByRole('button', { name: 'Shopping cart, 1 item' }),
    )
    const cartDialog = screen.getByRole('dialog', { name: 'Shopping cart' })
    await user.type(
      within(cartDialog).getByLabelText('Discount coupon'),
      'ALL25',
    )

    expect(within(cartDialog).getByTestId('cart-discount')).toHaveTextContent(
      '-£20.00',
    )
    expect(within(cartDialog).getByTestId('cart-total')).toHaveTextContent(
      '£71.99',
    )
  })

  it('keeps an applied coupon when the cart is closed and reopened', async () => {
    const user = userEvent.setup()
    const couponCustomer: Customer = {
      ...customer,
      deliveryCountry: 'GB',
      orderCurrency: 'GBP',
      discountCoupons: [
        { code: 'ALL25', discountPercentage: 25, category: null },
      ],
    }
    vi.mocked(loginCustomer).mockResolvedValueOnce(couponCustomer)
    storeCart([cartItem])
    renderApp()

    await signIn(user, couponCustomer)

    await user.click(
      screen.getByRole('button', { name: 'Shopping cart, 1 item' }),
    )
    const cartDialog = screen.getByRole('dialog', { name: 'Shopping cart' })
    await user.type(
      within(cartDialog).getByLabelText('Discount coupon'),
      'ALL25',
    )
    await user.click(
      within(cartDialog).getByRole('button', { name: 'Continue shopping' }),
    )

    await user.click(
      screen.getByRole('button', { name: 'Shopping cart, 1 item' }),
    )
    const reopenedDialog = screen.getByRole('dialog', {
      name: 'Shopping cart',
    })

    expect(
      within(reopenedDialog).getByLabelText('Discount coupon'),
    ).toHaveValue('ALL25')
    expect(
      within(reopenedDialog).getByTestId('cart-discount'),
    ).toHaveTextContent('-£20.00')
    expect(
      within(reopenedDialog).getByTestId('cart-total'),
    ).toHaveTextContent('£71.99')
  })

  it('recalculates an applied coupon when the delivery country changes', async () => {
    const user = userEvent.setup()
    const couponCustomer: Customer = {
      ...customer,
      deliveryCountry: 'GB',
      orderCurrency: 'GBP',
      discountCoupons: [
        { code: 'ALL25', discountPercentage: 25, category: null },
      ],
    }
    vi.mocked(loginCustomer).mockResolvedValueOnce(couponCustomer)
    storeCart([cartItem])
    renderApp()

    await signIn(user, couponCustomer)

    await user.click(
      screen.getByRole('button', { name: 'Shopping cart, 1 item' }),
    )
    let cartDialog = screen.getByRole('dialog', { name: 'Shopping cart' })
    await user.type(
      within(cartDialog).getByLabelText('Discount coupon'),
      'ALL25',
    )
    await user.click(
      within(cartDialog).getByRole('button', { name: 'Continue shopping' }),
    )

    await user.click(
      screen.getByRole('button', { name: 'Country: United Kingdom' }),
    )
    await user.click(screen.getByRole('option', { name: 'Ireland' }))

    await user.click(
      screen.getByRole('button', { name: 'Shopping cart, 1 item' }),
    )
    cartDialog = screen.getByRole('dialog', { name: 'Shopping cart' })

    expect(
      within(cartDialog).getByLabelText('Discount coupon'),
    ).toHaveValue('ALL25')
    expect(
      within(cartDialog).getByTestId('cart-discount'),
    ).toHaveTextContent('-€22.50')
    expect(
      within(cartDialog).getByTestId('cart-total'),
    ).toHaveTextContent('€83.01')
  })

  it('clears an applied coupon when the cart is cleared', async () => {
    const user = userEvent.setup()
    const couponCustomer: Customer = {
      ...customer,
      deliveryCountry: 'GB',
      orderCurrency: 'GBP',
      discountCoupons: [
        { code: 'ALL25', discountPercentage: 25, category: null },
      ],
    }
    vi.mocked(loginCustomer).mockResolvedValueOnce(couponCustomer)
    vi.mocked(fetchProducts).mockResolvedValue([product])
    storeCart([cartItem])
    renderApp()

    await signIn(user, couponCustomer)

    await user.click(
      screen.getByRole('button', { name: 'Shopping cart, 1 item' }),
    )
    const cartDialog = screen.getByRole('dialog', { name: 'Shopping cart' })
    await user.type(
      within(cartDialog).getByLabelText('Discount coupon'),
      'ALL25',
    )
    await user.click(
      within(cartDialog).getByRole('button', { name: 'Clear cart' }),
    )
    await user.click(
      within(cartDialog).getByRole('button', { name: 'Continue shopping' }),
    )

    await user.click(
      await screen.findByRole('button', { name: 'Add to cart' }),
    )
    await user.click(
      within(
        screen.getByRole('dialog', { name: 'Added to cart' }),
      ).getByRole('button', { name: 'Continue shopping' }),
    )

    await user.click(
      screen.getByRole('button', { name: 'Shopping cart, 1 item' }),
    )
    const reopenedDialog = screen.getByRole('dialog', {
      name: 'Shopping cart',
    })

    expect(
      within(reopenedDialog).getByLabelText('Discount coupon'),
    ).toHaveValue('')
    expect(
      within(reopenedDialog).queryByTestId('cart-discount'),
    ).not.toBeInTheDocument()
    expect(
      within(reopenedDialog).getByTestId('cart-total'),
    ).toHaveTextContent('£95.99')
  })

  it('does not ask a signed in customer to sign in again to place an order', async () => {
    const user = userEvent.setup()
    storeCart([cartItem])
    renderApp()

    await signIn(user)

    await openCartForOrder(user)

    expect(
      screen.getByRole('dialog', { name: 'Shopping cart' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('dialog', { name: 'Sign in' }),
    ).not.toBeInTheDocument()
  })

  it('places the order, clears the cart and opens the created order', async () => {
    const user = userEvent.setup()
    vi.mocked(loginCustomer).mockResolvedValueOnce(gbCustomer)
    vi.mocked(createOrder).mockResolvedValueOnce(placedOrder)
    vi.mocked(fetchOrder).mockResolvedValue(placedOrder)
    storeCart([cartItem])
    renderApp()

    await signIn(user, gbCustomer)
    await openCartForOrder(user)

    await waitFor(() =>
      expect(createOrder).toHaveBeenCalledWith(gbCustomer.email, {
        country: 'GB',
        items: [{ productId: '1', quantity: 1 }],
      }),
    )

    expect(
      await screen.findByRole('heading', { name: '#9F1D7C1E' }),
    ).toBeInTheDocument()
    expect(screen.getByTestId('order-total')).toHaveTextContent('£95.99')
    expect(
      screen.queryByRole('dialog', { name: 'Shopping cart' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Shopping cart, 0 items' }),
    ).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(CART_STORAGE_KEY) ?? 'null')).toEqual(
      [],
    )
  })

  it('shows the server-priced order rather than the cart estimate', async () => {
    const user = userEvent.setup()
    const serverOrder: Order = {
      ...placedOrder,
      items: [
        {
          ...placedOrder.items[0],
          unitPriceMinor: 5_000,
          lineSubtotalMinor: 5_000,
          vatMinor: 1_000,
          lineTotalMinor: 6_000,
        },
      ],
      subtotalMinor: 5_000,
      vatMinor: 1_000,
      totalMinor: 6_000,
    }
    vi.mocked(loginCustomer).mockResolvedValueOnce(gbCustomer)
    vi.mocked(createOrder).mockResolvedValueOnce(serverOrder)
    storeCart([cartItem])
    renderApp()

    await signIn(user, gbCustomer)
    await openCartForOrder(user)

    expect(await screen.findByTestId('order-total')).toHaveTextContent('£60.00')
  })

  it('excludes cart lines without a price in the delivery country', async () => {
    const user = userEvent.setup()
    vi.mocked(loginCustomer).mockResolvedValueOnce(gbCustomer)
    vi.mocked(createOrder).mockResolvedValueOnce(placedOrder)
    vi.mocked(fetchOrder).mockResolvedValue(placedOrder)
    storeCart([
      cartItem,
      {
        productId: '2',
        name: 'Euro Only Lamp',
        category: 'furniture',
        prices: { gbpMinor: null, eurMinor: 8999 },
        quantity: 2,
        maxQuantity: 5,
      },
    ])
    renderApp()

    await signIn(user, gbCustomer)
    await openCartForOrder(user, 3)

    await waitFor(() =>
      expect(createOrder).toHaveBeenCalledWith(gbCustomer.email, {
        country: 'GB',
        items: [{ productId: '1', quantity: 1 }],
      }),
    )
  })

  it('sends the applied coupon and lets the server price the order', async () => {
    const user = userEvent.setup()
    const couponCustomer: Customer = {
      ...gbCustomer,
      discountCoupons: [
        { code: 'ALL25', discountPercentage: 25, category: null },
      ],
    }
    vi.mocked(loginCustomer).mockResolvedValueOnce(couponCustomer)
    vi.mocked(createOrder).mockResolvedValueOnce(placedOrder)
    vi.mocked(fetchOrder).mockResolvedValue(placedOrder)
    storeCart([cartItem])
    renderApp()

    await signIn(user, couponCustomer)
    await user.click(
      screen.getByRole('button', { name: 'Shopping cart, 1 item' }),
    )
    const cartDialog = screen.getByRole('dialog', { name: 'Shopping cart' })
    await user.type(
      within(cartDialog).getByLabelText('Discount coupon'),
      'ALL25',
    )
    await user.click(
      within(cartDialog).getByRole('button', { name: 'Place order' }),
    )

    await waitFor(() =>
      expect(createOrder).toHaveBeenCalledWith(couponCustomer.email, {
        country: 'GB',
        items: [{ productId: '1', quantity: 1 }],
        couponCode: 'ALL25',
      }),
    )
  })

  it('shows a server placement error in the cart', async () => {
    const user = userEvent.setup()
    vi.mocked(loginCustomer).mockResolvedValueOnce(gbCustomer)
    vi.mocked(createOrder).mockRejectedValueOnce(
      new OrdersApiError(400, 'Only 1 unit of Aurora Smart Speaker is available'),
    )
    storeCart([cartItem])
    renderApp()

    await signIn(user, gbCustomer)
    await openCartForOrder(user)

    expect(
      await screen.findByRole('alert'),
    ).toHaveTextContent('Only 1 unit of Aurora Smart Speaker is available')
    expect(
      screen.getByRole('dialog', { name: 'Shopping cart' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Shopping cart, 1 item' }),
    ).toBeInTheDocument()
  })

  it('asks a customer to sign in again when the placement identity is rejected', async () => {
    const user = userEvent.setup()
    vi.mocked(loginCustomer).mockResolvedValueOnce(gbCustomer)
    vi.mocked(createOrder).mockRejectedValueOnce(
      new OrdersApiError(401, 'Unknown customer'),
    )
    storeCart([cartItem])
    renderApp()

    await signIn(user, gbCustomer)
    await openCartForOrder(user)

    const signInDialog = await screen.findByRole('dialog', { name: 'Sign in' })
    expect(
      within(signInDialog).getByText('Login to place the order'),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('dialog', { name: 'Shopping cart' }),
    ).not.toBeInTheDocument()
  })

  it('falls back to an ex-VAT total when VAT rates fail to load', async () => {
    const user = userEvent.setup()
    vi.mocked(fetchVatRates).mockRejectedValue(new Error('VAT unavailable'))
    storeCart([cartItem])
    renderApp()

    await user.click(
      screen.getByRole('button', { name: 'Shopping cart, 1 item' }),
    )

    const dialog = screen.getByRole('dialog', { name: 'Shopping cart' })

    expect(
      await within(dialog).findByText(
        'VAT is unavailable, so the total excludes it.',
      ),
    ).toBeInTheDocument()
    expect(within(dialog).getByTestId('cart-total')).toHaveTextContent('£79.99')
  })

  it('returns focus to the product after viewing the cart from the confirmation', async () => {
    const user = userEvent.setup()
    vi.mocked(fetchProducts).mockResolvedValue([product])
    renderApp()

    const addButton = await screen.findByRole('button', {
      name: 'Add to cart',
    })
    await user.click(addButton)

    const confirmation = screen.getByRole('dialog', { name: 'Added to cart' })
    await user.click(
      within(confirmation).getByRole('button', { name: 'View cart' }),
    )

    expect(screen.getByRole('dialog', { name: 'Shopping cart' })).toHaveFocus()

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(addButton).toHaveFocus()
  })

  it('confirms the updated quantity when the same product is added again', async () => {
    const user = userEvent.setup()
    vi.mocked(fetchProducts).mockResolvedValue([product])
    renderApp()

    await user.click(
      await screen.findByRole('button', { name: 'Add to cart' }),
    )
    await user.click(
      within(screen.getByRole('dialog', { name: 'Added to cart' })).getByRole(
        'button',
        { name: 'Continue shopping' },
      ),
    )

    await user.click(screen.getByRole('button', { name: 'Add to cart' }))

    const confirmation = screen.getByRole('dialog', { name: 'Added to cart' })
    expect(within(confirmation).getByText('2')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Shopping cart, 2 items' }),
    ).toBeInTheDocument()

    await user.click(
      within(confirmation).getByRole('button', { name: 'Continue shopping' }),
    )

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Shopping cart, 2 items' }),
    ).toBeInTheDocument()
  })

  it('restores a cart saved by a previous visit', async () => {
    storeCart([{ ...cartItem, quantity: 2 }])
    renderApp()

    expect(
      screen.getByRole('button', { name: 'Shopping cart, 2 items' }),
    ).toBeInTheDocument()

    expect(await screen.findByText('No products available yet.')).toBeInTheDocument()
  })

  it('updates and clears the cart from the dialog', async () => {
    const user = userEvent.setup()
    storeCart([cartItem])
    renderApp()

    await user.click(
      screen.getByRole('button', { name: 'Shopping cart, 1 item' }),
    )

    const dialog = screen.getByRole('dialog')
    await user.click(
      within(dialog).getByRole('button', {
        name: 'Increase quantity of Aurora Smart Speaker',
      }),
    )

    expect(
      screen.getByRole('button', { name: 'Shopping cart, 2 items' }),
    ).toBeInTheDocument()
    expect(within(dialog).getByTestId('cart-total')).toHaveTextContent(
      '£191.98',
    )

    await user.click(within(dialog).getByRole('button', { name: 'Clear cart' }))

    expect(within(dialog).getByText('Your shopping cart is empty.')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Shopping cart, 0 items' }),
    ).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(CART_STORAGE_KEY) ?? 'null')).toEqual(
      [],
    )
  })

  it('does not add more units than are in stock', async () => {
    const user = userEvent.setup()
    vi.mocked(fetchProducts).mockResolvedValue([{ ...product, inStock: 1 }])
    renderApp()

    await user.click(
      await screen.findByRole('button', { name: 'Add to cart' }),
    )
    await user.click(
      within(screen.getByRole('dialog', { name: 'Added to cart' })).getByRole(
        'button',
        { name: 'Continue shopping' },
      ),
    )

    await user.click(screen.getByRole('button', { name: 'Add to cart' }))

    const confirmation = screen.getByRole('dialog', { name: 'Added to cart' })
    expect(within(confirmation).getByText('1')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Shopping cart, 1 item' }),
    ).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(CART_STORAGE_KEY) ?? '[]')).toEqual([
      {
        productId: '1',
        name: 'Aurora Smart Speaker',
        category: 'electronics',
        prices: { gbpMinor: 7999, eurMinor: 8999 },
        quantity: 1,
        maxQuantity: 1,
      },
    ])
  })

  it('clears the cart when signing out', async () => {
    const user = userEvent.setup()
    storeCart([{ ...cartItem, quantity: 2 }])
    renderApp()

    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Email'), customer.email)
    await user.click(within(dialog).getByRole('button', { name: 'Sign in' }))

    await screen.findByText(customer.name)
    expect(
      screen.getByRole('button', { name: 'Shopping cart, 2 items' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sign out' }))

    expect(
      screen.getByRole('button', { name: 'Shopping cart, 0 items' }),
    ).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(CART_STORAGE_KEY) ?? 'null')).toEqual(
      [],
    )
  })
})

describe('App orders and stored identity', () => {
  it('restores the stored identity on startup', async () => {
    storeCustomerEmail(customer.email)
    renderApp()

    expect(screen.getByRole('status')).toHaveTextContent(
      'Restoring your session…',
    )
    expect(
      screen.queryByRole('button', { name: 'Sign in' }),
    ).not.toBeInTheDocument()

    expect(await screen.findByText(customer.name)).toBeInTheDocument()
    expect(loginCustomer).toHaveBeenCalledWith(customer.email)
  })

  it('clears a stored identity the API no longer recognises', async () => {
    storeCustomerEmail(customer.email)
    vi.mocked(loginCustomer).mockRejectedValueOnce(
      new CustomerLoginError(401),
    )
    renderApp()

    expect(
      await screen.findByRole('button', { name: 'Sign in' }),
    ).toBeInTheDocument()
    expect(
      localStorage.getItem(CUSTOMER_EMAIL_STORAGE_KEY),
    ).toBeNull()
  })

  it('opens the orders page from the header and clears it on sign-out', async () => {
    const user = userEvent.setup()
    renderApp()

    await signIn(user)

    await user.click(screen.getByRole('link', { name: 'Orders' }))

    expect(
      await screen.findByText('You have not placed any orders yet.'),
    ).toBeInTheDocument()
    expect(fetchOrders).toHaveBeenCalledWith(customer.email, {
      signal: expect.any(AbortSignal),
    })
    expect(localStorage.getItem(CUSTOMER_EMAIL_STORAGE_KEY)).toBe(
      customer.email,
    )

    await user.click(screen.getByRole('button', { name: 'Sign out' }))

    expect(
      localStorage.getItem(CUSTOMER_EMAIL_STORAGE_KEY),
    ).toBeNull()
  })

  it('keeps the requested order route after signing in', async () => {
    const user = userEvent.setup()
    const initialEntries = [`/orders/${directOrder.id}`]
    vi.mocked(fetchOrder).mockResolvedValue(directOrder)
    renderApp(initialEntries)

    expect(
      screen.getByText('Sign in to view this order.'),
    ).toBeInTheDocument()

    await user.click(
      within(screen.getByRole('main')).getByRole('button', {
        name: 'Sign in',
      }),
    )
    const dialog = screen.getByRole('dialog', { name: 'Sign in' })
    await user.type(within(dialog).getByLabelText('Email'), customer.email)
    await user.click(
      within(dialog).getByRole('button', { name: 'Sign in' }),
    )

    expect(
      await screen.findByRole('heading', { name: '#9F1D7C1E' }),
    ).toBeInTheDocument()
    expect(fetchOrder).toHaveBeenCalledWith(customer.email, directOrder.id, {
      signal: expect.any(AbortSignal),
    })
  })
})
