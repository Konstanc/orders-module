import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { loginCustomer, type Customer } from './api/customers'
import { fetchProducts } from './api/products'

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

const customer: Customer = {
  id: 'customer-1',
  name: 'Arthur Clarke',
  email: 'arthur.clarke@rama.com',
  deliveryCountry: 'IE',
  orderCurrency: 'EUR',
  completedOrdersCount: 0,
  abandonedOrdersCount: 0,
}

function renderApp() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/products']}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.mocked(fetchProducts).mockReset().mockResolvedValue([])
  vi.mocked(loginCustomer).mockReset().mockResolvedValue(customer)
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
