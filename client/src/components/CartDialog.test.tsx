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

function renderDialog(
  items: readonly CartItem[] = [item()],
  country: 'GB' | 'IE' = 'GB',
  vatPercent: number | null = country === 'IE' ? 23 : 20,
  isVatPending = false,
) {
  const handlers = {
    onClose: vi.fn(),
    onRemoveItem: vi.fn(),
    onQuantityChange: vi.fn(),
    onClear: vi.fn(),
    onPlaceOrder: vi.fn(),
  }

  render(
    <CartDialog
      items={items}
      country={country}
      vatPercent={vatPercent}
      isVatPending={isVatPending}
      {...handlers}
    />,
  )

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
    expect(screen.getByTestId('cart-subtotal')).toHaveTextContent('£218.98')
    expect(screen.getByTestId('cart-vat')).toHaveTextContent('£43.80')
    expect(screen.getByTestId('cart-total')).toHaveTextContent('£262.78')
  })

  it('shows the subtotal, VAT and total with VAT', () => {
    renderDialog([item({ quantity: 2 })])

    expect(screen.getByText('Subtotal (ex VAT)')).toBeInTheDocument()
    expect(screen.getByTestId('cart-subtotal')).toHaveTextContent('£159.98')
    expect(screen.getByText('VAT (20%)')).toBeInTheDocument()
    expect(screen.getByTestId('cart-vat')).toHaveTextContent('£32.00')
    expect(screen.getByText('Total (inc VAT)')).toBeInTheDocument()
    expect(screen.getByTestId('cart-total')).toHaveTextContent('£191.98')
    expect(screen.queryByText(/incl\. VAT \(20%\)/)).not.toBeInTheDocument()
  })

  it('shows the total in the selected country currency', () => {
    renderDialog([item({ quantity: 2 })], 'IE')

    expect(screen.getByText('€89.99 each')).toBeInTheDocument()
    expect(screen.queryByText('€110.69 each')).not.toBeInTheDocument()
    expect(screen.getByText('VAT (23%)')).toBeInTheDocument()
    expect(screen.getByTestId('cart-total')).toHaveTextContent('€221.38')
  })

  it('shows the ex-VAT total while the rate is unavailable', () => {
    renderDialog([item()], 'GB', null)

    expect(screen.getByTestId('cart-subtotal')).toHaveTextContent('£79.99')
    expect(screen.queryByTestId('cart-vat')).not.toBeInTheDocument()
    expect(screen.queryByText('Total (inc VAT)')).not.toBeInTheDocument()
    expect(screen.getByText('Total (ex VAT)')).toBeInTheDocument()
    expect(screen.getByTestId('cart-total')).toHaveTextContent('£79.99')
    expect(
      screen.getByText('VAT is unavailable, so the total excludes it.'),
    ).toBeInTheDocument()
  })

  it('shows a loading total while the rate is being fetched', () => {
    renderDialog([item()], 'GB', null, true)

    expect(screen.getByTestId('cart-subtotal')).toHaveTextContent('£79.99')
    expect(screen.queryByTestId('cart-vat')).not.toBeInTheDocument()
    expect(screen.getByText('Calculating VAT…')).toBeInTheDocument()
    expect(screen.queryByText(/VAT is unavailable/)).not.toBeInTheDocument()
    expect(screen.getByText('Total')).toBeInTheDocument()
    expect(screen.getByTestId('cart-total')).toHaveTextContent('—')
    expect(
      screen.getByRole('button', { name: 'Place order' }),
    ).toBeDisabled()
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
    expect(screen.getByTestId('cart-total')).toHaveTextContent('€110.69')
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

  it('asks to place the order', async () => {
    const user = userEvent.setup()
    const { onPlaceOrder } = renderDialog()

    await user.click(screen.getByRole('button', { name: 'Place order' }))

    expect(onPlaceOrder).toHaveBeenCalledTimes(1)
  })

  it('shows the order button when at least one line is available', () => {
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

    expect(
      screen.getByRole('button', { name: 'Place order' }),
    ).toBeInTheDocument()
  })

  it('hides the order button when no line is available in the country', () => {
    renderDialog(
      [item({ prices: { gbpMinor: 7999, eurMinor: null } })],
      'IE',
    )

    expect(
      screen.queryByRole('button', { name: 'Place order' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Continue shopping' }),
    ).toBeInTheDocument()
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
        vatPercent={20}
        isVatPending={false}
        onClose={() => {}}
        onRemoveItem={() => {}}
        onQuantityChange={() => {}}
        onClear={() => {}}
        onPlaceOrder={() => {}}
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
    const placeOrderButton = screen.getByRole('button', {
      name: 'Place order',
    })

    expect(screen.getByRole('dialog')).toHaveFocus()

    await user.tab({ shift: true })
    expect(placeOrderButton).toHaveFocus()

    await user.tab()
    expect(closeButton).toHaveFocus()

    await user.tab({ shift: true })
    expect(placeOrderButton).toHaveFocus()

    await user.tab({ shift: true })
    expect(continueButton).toHaveFocus()
  })
})
