import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { CartItem } from '../lib/cart'
import CartDialog from './CartDialog'

function item(overrides: Partial<CartItem> = {}): CartItem {
  return {
    productId: '1',
    name: 'Aurora Smart Speaker',
    prices: { gbpMinor: 7999, eurMinor: 8999 },
    quantity: 1,
    maxQuantity: 10,
    ...overrides,
  }
}

function renderDialog(items: CartItem[] = [item()], country: 'GB' | 'IE' = 'GB') {
  const handlers = {
    onClose: vi.fn(),
    onRemoveItem: vi.fn(),
    onQuantityChange: vi.fn(),
    onClear: vi.fn(),
  }

  render(<CartDialog items={items} country={country} {...handlers} />)

  return handlers
}

describe('CartDialog', () => {
  it('shows an empty state when the cart has no items', () => {
    renderDialog([])

    expect(screen.getByText('Your shopping cart is empty.')).toBeInTheDocument()
    expect(screen.queryByText('Total')).not.toBeInTheDocument()
  })

  it('lists cart lines with their quantity and prices', () => {
    renderDialog([
      item({ quantity: 2 }),
      item({
        productId: '2',
        name: 'Cedar Coat Stand',
        prices: { gbpMinor: 5900, eurMinor: 6900 },
      }),
    ])

    expect(screen.getByText('Aurora Smart Speaker')).toBeInTheDocument()
    expect(screen.getByText('Cedar Coat Stand')).toBeInTheDocument()
    expect(screen.getByText('3 items')).toBeInTheDocument()
    expect(screen.getByText('£79.99 each')).toBeInTheDocument()
    expect(screen.getByTestId('cart-total')).toHaveTextContent('£218.98')
  })

  it('shows the total in the selected country currency', () => {
    renderDialog([item({ quantity: 2 })], 'IE')

    expect(screen.getByText('€89.99 each')).toBeInTheDocument()
    expect(screen.getByTestId('cart-total')).toHaveTextContent('€179.98')
  })

  it('keeps lines without a price for the country out of the total', () => {
    renderDialog(
      [
        item(),
        item({
          productId: '2',
          name: 'Sterling Only Lamp',
          prices: { gbpMinor: 5000, eurMinor: null },
        }),
      ],
      'IE',
    )

    expect(screen.getByText('Not available in Ireland')).toBeInTheDocument()
    expect(screen.getByTestId('cart-total')).toHaveTextContent('€89.99')
    expect(
      screen.getByText(
        'Items not available in Ireland are excluded from the total.',
      ),
    ).toBeInTheDocument()
  })

  it('says the total is unavailable when no line can be bought there', () => {
    renderDialog(
      [item({ prices: { gbpMinor: 7999, eurMinor: null } })],
      'IE',
    )

    expect(screen.getByTestId('cart-total')).toHaveTextContent(
      'Not available in Ireland',
    )
    expect(
      screen.queryByText(/excluded from the total/),
    ).not.toBeInTheDocument()
  })

  it('changes a line quantity', async () => {
    const user = userEvent.setup()
    const { onQuantityChange } = renderDialog([item({ quantity: 2 })])

    await user.click(
      screen.getByRole('button', {
        name: 'Increase quantity of Aurora Smart Speaker',
      }),
    )
    expect(onQuantityChange).toHaveBeenCalledWith('1', 3)

    await user.click(
      screen.getByRole('button', {
        name: 'Decrease quantity of Aurora Smart Speaker',
      }),
    )
    expect(onQuantityChange).toHaveBeenCalledWith('1', 1)
  })

  it('does not let the quantity of a single item go below one', () => {
    renderDialog()

    expect(
      screen.getByRole('button', {
        name: 'Decrease quantity of Aurora Smart Speaker',
      }),
    ).toBeDisabled()
  })

  it('does not let the quantity exceed the stock limit', () => {
    renderDialog([item({ quantity: 4, maxQuantity: 4 })])

    expect(
      screen.getByRole('button', {
        name: 'Increase quantity of Aurora Smart Speaker',
      }),
    ).toBeDisabled()
  })

  it('removes a line', async () => {
    const user = userEvent.setup()
    const { onRemoveItem } = renderDialog()

    await user.click(
      screen.getByRole('button', {
        name: 'Remove Aurora Smart Speaker from cart',
      }),
    )

    expect(onRemoveItem).toHaveBeenCalledWith('1')
  })

  it('clears the cart', async () => {
    const user = userEvent.setup()
    const { onClear } = renderDialog()

    await user.click(screen.getByRole('button', { name: 'Clear cart' }))

    expect(onClear).toHaveBeenCalledTimes(1)
  })

  it('closes with the close button, Continue shopping and Escape', async () => {
    const user = userEvent.setup()
    const { onClose } = renderDialog()
    const dialog = screen.getByRole('dialog')

    await user.click(
      within(dialog).getByRole('button', { name: 'Close shopping cart' }),
    )
    expect(onClose).toHaveBeenCalledTimes(1)

    await user.click(
      within(dialog).getByRole('button', { name: 'Continue shopping' }),
    )
    expect(onClose).toHaveBeenCalledTimes(2)

    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(3)
  })

  it('locks page scroll while open and restores it when closed', () => {
    const { unmount } = render(
      <CartDialog
        items={[]}
        country="GB"
        onClose={() => {}}
        onRemoveItem={() => {}}
        onQuantityChange={() => {}}
        onClear={() => {}}
      />,
    )

    expect(document.body.style.overflow).toBe('hidden')

    unmount()

    expect(document.body.style.overflow).toBe('')
  })

  it('keeps Tab focus inside the dialog', async () => {
    const user = userEvent.setup()
    renderDialog()
    const closeButton = screen.getByRole('button', {
      name: 'Close shopping cart',
    })
    const continueButton = screen.getByRole('button', {
      name: 'Continue shopping',
    })

    expect(screen.getByRole('dialog')).toHaveFocus()

    await user.tab({ shift: true })
    expect(continueButton).toHaveFocus()

    await user.tab()
    expect(closeButton).toHaveFocus()
  })
})
