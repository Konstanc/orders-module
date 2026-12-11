import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { Customer } from '../api/customers'
import { DEFAULT_COUNTRY, type CountryCode } from '../lib/countries'
import Header from './Header'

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

function HeaderHarness({
  signedInCustomer = null,
  cartItemCount = 0,
  onOpenCart = () => {},
}: {
  signedInCustomer?: Customer | null
  cartItemCount?: number
  onOpenCart?: () => void
}) {
  const [country, setCountry] = useState<CountryCode>(DEFAULT_COUNTRY)

  return (
    <MemoryRouter>
      <Header
        country={country}
        customer={signedInCustomer}
        cartItemCount={cartItemCount}
        onCountryChange={setCountry}
        onOpenCart={onOpenCart}
        onSignIn={() => {}}
        onSignOut={() => {}}
      />
    </MemoryRouter>
  )
}

describe('Header', () => {
  it('shows only the flag of the selected country', () => {
    render(<HeaderHarness />)

    const selector = screen.getByRole('button', {
      name: 'Country: United Kingdom',
    })

    expect(selector.textContent).toBe('')
    expect(
      screen.getByRole('img', { name: 'Flag of United Kingdom' }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/GB/)).not.toBeInTheDocument()
    expect(screen.queryByText(/United Kingdom/)).not.toBeInTheDocument()
  })

  it('shows country names only while the menu is open', async () => {
    const user = userEvent.setup()
    render(<HeaderHarness />)

    await user.click(
      screen.getByRole('button', { name: 'Country: United Kingdom' }),
    )

    expect(screen.getByRole('option', { name: 'Ireland' })).toBeInTheDocument()
  })

  it('switches the flag when another country is selected', async () => {
    const user = userEvent.setup()
    render(<HeaderHarness />)

    await user.click(
      screen.getByRole('button', { name: 'Country: United Kingdom' }),
    )
    await user.click(screen.getByRole('option', { name: 'Ireland' }))

    expect(
      screen.getByRole('button', { name: 'Country: Ireland' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('img', { name: 'Flag of Ireland' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('img', { name: 'Flag of United Kingdom' }),
    ).not.toBeInTheDocument()
  })

  it('opens the menu with the keyboard and closes it with Escape', async () => {
    const user = userEvent.setup()
    render(<HeaderHarness />)

    const selector = screen.getByRole('button', {
      name: 'Country: United Kingdom',
    })
    selector.focus()
    await user.keyboard('{ArrowDown}')

    expect(
      await screen.findByRole('option', { name: 'Ireland' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('option', { name: 'United Kingdom' }),
    ).toHaveFocus()

    await user.keyboard('{Escape}')

    expect(
      screen.queryByRole('option', { name: 'Ireland' }),
    ).not.toBeInTheDocument()
    expect(selector).toHaveFocus()
  })

  it('returns focus to the trigger when tabbing out of the options', async () => {
    const user = userEvent.setup()
    render(<HeaderHarness />)

    const selector = screen.getByRole('button', {
      name: 'Country: United Kingdom',
    })
    await user.click(selector)

    expect(
      screen.getByRole('option', { name: 'United Kingdom' }),
    ).toHaveFocus()

    await user.tab({ shift: true })
    expect(selector).toHaveFocus()

    await user.keyboard('{Escape}')

    expect(
      screen.queryByRole('option', { name: 'Ireland' }),
    ).not.toBeInTheDocument()
    expect(selector).toHaveFocus()
  })

  it('closes the menu when clicking outside the selector', async () => {
    const user = userEvent.setup()
    render(
      <>
        <button type="button">Outside</button>
        <HeaderHarness />
      </>,
    )

    await user.click(
      screen.getByRole('button', { name: 'Country: United Kingdom' }),
    )
    expect(screen.getByRole('option', { name: 'Ireland' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Outside' }))

    expect(
      screen.queryByRole('option', { name: 'Ireland' }),
    ).not.toBeInTheDocument()
  })

  it('closes the menu when keyboard focus leaves the selector', async () => {
    const user = userEvent.setup()
    render(
      <>
        <button type="button">Before selector</button>
        <HeaderHarness />
      </>,
    )

    const selector = screen.getByRole('button', {
      name: 'Country: United Kingdom',
    })
    await user.click(selector)
    await user.tab({ shift: true })
    await user.tab({ shift: true })

    expect(
      screen.getByRole('button', { name: 'Before selector' }),
    ).toHaveFocus()
    expect(
      screen.queryByRole('option', { name: 'Ireland' }),
    ).not.toBeInTheDocument()
  })

  it('shows a sign in button while signed out', () => {
    render(<HeaderHarness />)

    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.queryByText(customer.name)).not.toBeInTheDocument()
  })

  it('shows the customer name and email while signed in', () => {
    render(<HeaderHarness signedInCustomer={customer} />)

    expect(screen.getByText(customer.name)).toBeInTheDocument()
    expect(screen.getByText(customer.email)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Sign out' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Sign in' }),
    ).not.toBeInTheDocument()
  })

  it('shows the orders link only while signed in', () => {
    const { rerender } = render(
      <MemoryRouter>
        <Header
          country={DEFAULT_COUNTRY}
          customer={null}
          cartItemCount={0}
          onCountryChange={() => {}}
          onOpenCart={() => {}}
          onSignIn={() => {}}
          onSignOut={() => {}}
        />
      </MemoryRouter>,
    )

    expect(
      screen.queryByRole('link', { name: 'Orders' }),
    ).not.toBeInTheDocument()

    rerender(
      <MemoryRouter>
        <Header
          country={DEFAULT_COUNTRY}
          customer={customer}
          cartItemCount={0}
          onCountryChange={() => {}}
          onOpenCart={() => {}}
          onSignIn={() => {}}
          onSignOut={() => {}}
        />
      </MemoryRouter>,
    )

    expect(screen.getByRole('link', { name: 'Orders' })).toHaveAttribute(
      'href',
      '/orders',
    )
  })

  it('shows the cart item count and opens the cart', async () => {
    const user = userEvent.setup()
    const onOpenCart = vi.fn()
    render(<HeaderHarness cartItemCount={3} onOpenCart={onOpenCart} />)

    const cartButton = screen.getByRole('button', {
      name: 'Shopping cart, 3 items',
    })

    expect(cartButton).toHaveTextContent('3')

    await user.click(cartButton)

    expect(onOpenCart).toHaveBeenCalledTimes(1)
  })

  it('labels an empty cart', () => {
    render(<HeaderHarness />)

    expect(
      screen.getByRole('button', { name: 'Shopping cart, 0 items' }),
    ).toBeInTheDocument()
  })
})
