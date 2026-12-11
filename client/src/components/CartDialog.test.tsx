import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { DiscountCoupon } from '../api/customers'
import {
  removeCartItem,
  setCartItemQuantity,
  type CartItem,
} from '../lib/cart'
import CartDialog from './CartDialog'

function item(overrides: Partial<CartItem> = {}): CartItem {
  return {
    productId: '1',
    name: 'Aurora Smart Speaker',
    category: 'electronics',
    prices: { gbpMinor: 7999, eurMinor: 8999 },
    quantity: 1,
    maxQuantity: 10,
    ...overrides,
  }
}

async function applyCoupon(
  user: ReturnType<typeof userEvent.setup>,
  code: string,
) {
  await user.type(screen.getByLabelText('Discount coupon'), code)
}

function renderDialog(
  items: readonly CartItem[] = [item()],
  country: 'GB' | 'IE' = 'GB',
  vatPercent: number | null = country === 'IE' ? 23 : 20,
  isVatPending = false,
  discountCoupons?: readonly DiscountCoupon[],
) {
  const handlers = {
    onClose: vi.fn(),
    onRemoveItem: vi.fn(),
    onQuantityChange: vi.fn(),
    onClear: vi.fn(),
    onPlaceOrder: vi.fn(),
  }

  function DialogHarness() {
    const [cartItems, setCartItems] = useState<readonly CartItem[]>(items)
    const [appliedCouponCode, setAppliedCouponCode] = useState<string | null>(
      null,
    )

    return (
      <CartDialog
        items={cartItems}
        country={country}
        vatPercent={vatPercent}
        isVatPending={isVatPending}
        discountCoupons={discountCoupons}
        appliedCouponCode={appliedCouponCode}
        onAppliedCouponCodeChange={setAppliedCouponCode}
        onRemoveItem={(productId) => {
          handlers.onRemoveItem(productId)
          setCartItems((current) => removeCartItem(current, productId))
        }}
        onQuantityChange={(productId, quantity) => {
          handlers.onQuantityChange(productId, quantity)
          setCartItems((current) =>
            setCartItemQuantity(current, productId, quantity),
          )
        }}
        onClose={handlers.onClose}
        onClear={handlers.onClear}
        onPlaceOrder={handlers.onPlaceOrder}
      />
    )
  }

  render(<DialogHarness />)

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

  it('hides the discount coupon field when the customer has no usable coupons', () => {
    renderDialog([item()], 'GB', 20, false, [
      { code: 'ZERO', discountPercentage: 0, category: null },
    ])

    expect(screen.queryByLabelText('Discount coupon')).not.toBeInTheDocument()
  })

  it('shows the discount coupon field when the customer has a usable coupon', () => {
    renderDialog([item()], 'GB', 20, false, [
      { code: 'ALL25', discountPercentage: 25, category: null },
    ])

    expect(screen.getByLabelText('Discount coupon')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Apply' }),
    ).not.toBeInTheDocument()
  })

  it('applies a coupon as soon as the code is entered', async () => {
    const user = userEvent.setup()
    renderDialog([item()], 'GB', 20, false, [
      { code: 'ALL25', discountPercentage: 25, category: null },
    ])

    const input = screen.getByLabelText('Discount coupon')
    await user.type(input, 'ALL2')
    expect(screen.queryByTestId('cart-discount')).not.toBeInTheDocument()

    await user.type(input, '5')

    expect(screen.getByTestId('cart-discount')).toHaveTextContent('-£20.00')
  })

  it('applies a coupon when the field loses focus', async () => {
    const user = userEvent.setup()
    renderDialog([item()], 'GB', 20, false, [
      { code: 'ALL25', discountPercentage: 25, category: null },
    ])

    await user.type(screen.getByLabelText('Discount coupon'), 'ALL25')
    await user.tab()

    expect(screen.getByTestId('cart-discount')).toHaveTextContent('-£20.00')
  })

  it('applies a valid coupon before calculating VAT', async () => {
    const user = userEvent.setup()
    renderDialog([item()], 'GB', 20, false, [
      { code: 'ALL25', discountPercentage: 25, category: null },
    ])

    await applyCoupon(user, 'ALL25')

    expect(
      screen.getByText('Discount coupon ALL25 applied.'),
    ).toBeInTheDocument()
    expect(screen.getByTestId('cart-subtotal')).toHaveTextContent('£79.99')
    expect(screen.getByTestId('cart-discount')).toHaveTextContent('-£20.00')
    // An all-products coupon is only shown in the summary.
    expect(
      screen.queryByTestId('cart-line-discount-1'),
    ).not.toBeInTheDocument()
    // 25% off £79.99 leaves £59.99 net; VAT is charged on that amount.
    expect(screen.getByTestId('cart-vat')).toHaveTextContent('£12.00')
    expect(screen.getByTestId('cart-total')).toHaveTextContent('£71.99')
  })

  it('applies a category coupon only to products in that category', async () => {
    const user = userEvent.setup()
    renderDialog(
      [
        item(),
        item({
          productId: '2',
          name: 'Emperor Chair',
          category: 'furniture',
          prices: { gbpMinor: 12500, eurMinor: null },
        }),
      ],
      'GB',
      20,
      false,
      [
        {
          code: 'FURNITURE20',
          discountPercentage: 20,
          category: 'furniture',
        },
      ],
    )

    await applyCoupon(user, 'FURNITURE20')

    expect(screen.getByTestId('cart-subtotal')).toHaveTextContent('£204.99')
    // Only the £125.00 chair gets the 20% discount, shown on its line and in
    // the summary.
    expect(screen.getByTestId('cart-line-discount-2')).toHaveTextContent(
      'Discount (FURNITURE20): -£25.00',
    )
    expect(
      screen.queryByTestId('cart-line-discount-1'),
    ).not.toBeInTheDocument()
    expect(screen.getByTestId('cart-discount')).toHaveTextContent('-£25.00')
    expect(screen.getByTestId('cart-vat')).toHaveTextContent('£36.00')
    expect(screen.getByTestId('cart-total')).toHaveTextContent('£215.99')
  })

  it('shows a category coupon only in the summary when it discounts every product', async () => {
    const user = userEvent.setup()
    renderDialog([item()], 'GB', 20, false, [
      {
        code: 'ELECTRONICS10',
        discountPercentage: 10,
        category: 'electronics',
      },
    ])

    await applyCoupon(user, 'ELECTRONICS10')

    expect(
      screen.queryByTestId('cart-line-discount-1'),
    ).not.toBeInTheDocument()
    expect(screen.getByTestId('cart-discount')).toHaveTextContent('-£8.00')
  })

  it('says so when a category coupon matches nothing in the cart', async () => {
    const user = userEvent.setup()
    renderDialog([item()], 'GB', 20, false, [
      {
        code: 'FURNITURE20',
        discountPercentage: 20,
        category: 'furniture',
      },
    ])

    await applyCoupon(user, 'FURNITURE20')

    expect(
      screen.getByText(
        'Discount coupon FURNITURE20 does not apply to any items in your cart.',
      ),
    ).toBeInTheDocument()
    // No zero discount row, and the VAT stays calculated per line, so the
    // total is exactly what it was before the coupon was entered.
    expect(screen.queryByTestId('cart-discount')).not.toBeInTheDocument()
    expect(screen.getByTestId('cart-vat')).toHaveTextContent('£16.00')
    expect(screen.getByTestId('cart-total')).toHaveTextContent('£95.99')
  })

  it('disables Place order when the applied coupon gives no discount', async () => {
    const user = userEvent.setup()
    renderDialog([item()], 'GB', 20, false, [
      {
        code: 'FURNITURE20',
        discountPercentage: 20,
        category: 'furniture',
      },
    ])

    await applyCoupon(user, 'FURNITURE20')

    expect(
      screen.getByText(
        'Discount coupon FURNITURE20 does not apply to any items in your cart.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Place order' }),
    ).toBeDisabled()
  })

  it('explains when a coupon rounds to no discount and blocks placement', async () => {
    const user = userEvent.setup()
    renderDialog(
      [item({ prices: { gbpMinor: 1, eurMinor: 1 } })],
      'GB',
      20,
      false,
      [{ code: 'ALL25', discountPercentage: 25, category: null }],
    )

    await applyCoupon(user, 'ALL25')

    expect(
      screen.getByText(
        'Discount coupon ALL25 gives no discount on these items.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Place order' }),
    ).toBeDisabled()
  })

  it('disables Place order while the order is being submitted', () => {
    render(
      <CartDialog
        items={[item()]}
        country="GB"
        vatPercent={20}
        isVatPending={false}
        appliedCouponCode={null}
        onAppliedCouponCodeChange={() => {}}
        onClose={() => {}}
        onRemoveItem={() => {}}
        onQuantityChange={() => {}}
        onClear={() => {}}
        onPlaceOrder={() => {}}
        isPlacingOrder
      />,
    )

    expect(
      screen.getByRole('button', { name: 'Placing order…' }),
    ).toBeDisabled()
  })

  it('shows a placement error inline', () => {
    render(
      <CartDialog
        items={[item()]}
        country="GB"
        vatPercent={20}
        isVatPending={false}
        appliedCouponCode={null}
        onAppliedCouponCodeChange={() => {}}
        onClose={() => {}}
        onRemoveItem={() => {}}
        onQuantityChange={() => {}}
        onClear={() => {}}
        onPlaceOrder={() => {}}
        placeOrderError="Only 1 unit of Aurora Smart Speaker is available"
      />,
    )

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Only 1 unit of Aurora Smart Speaker is available',
    )
  })

  it('calculates VAT per line after each line gets its discount', async () => {
    const user = userEvent.setup()
    renderDialog(
      [
        item({ productId: '1', prices: { gbpMinor: 125, eurMinor: 125 } }),
        item({
          productId: '2',
          name: 'Tiny Sticker',
          category: null,
          prices: { gbpMinor: 125, eurMinor: 125 },
        }),
      ],
      'GB',
      20,
      false,
      [{ code: 'ALL10', discountPercentage: 10, category: null }],
    )

    await applyCoupon(user, 'ALL10')

    // Each line: 125 - round(12.5)=13 net -> VAT round(112 * 20%)=22.
    // Summing per line gives £0.44 VAT and £2.68 total; charging VAT on the
    // combined discounted total would wrongly give £0.45 and £2.70.
    expect(screen.getByTestId('cart-discount')).toHaveTextContent('-£0.26')
    expect(screen.getByTestId('cart-vat')).toHaveTextContent('£0.44')
    expect(screen.getByTestId('cart-total')).toHaveTextContent('£2.68')
  })

  it('recalculates the discount when the cart quantity changes', async () => {
    const user = userEvent.setup()
    renderDialog([item({ quantity: 2 })], 'GB', 20, false, [
      { code: 'ALL25', discountPercentage: 25, category: null },
    ])

    await applyCoupon(user, 'ALL25')
    expect(screen.getByTestId('cart-discount')).toHaveTextContent('-£40.00')

    await user.click(
      screen.getByRole('button', {
        name: 'Increase quantity of Aurora Smart Speaker',
      }),
    )

    expect(screen.getByTestId('cart-discount')).toHaveTextContent('-£59.99')
  })

  it('stops applying a category coupon when its products leave the cart', async () => {
    const user = userEvent.setup()
    renderDialog(
      [
        item(),
        item({
          productId: '2',
          name: 'Emperor Chair',
          category: 'furniture',
          prices: { gbpMinor: 12500, eurMinor: null },
        }),
      ],
      'GB',
      20,
      false,
      [
        {
          code: 'FURNITURE20',
          discountPercentage: 20,
          category: 'furniture',
        },
      ],
    )

    await applyCoupon(user, 'FURNITURE20')
    expect(screen.getByTestId('cart-discount')).toHaveTextContent('-£25.00')

    await user.click(
      screen.getByRole('button', { name: 'Remove Emperor Chair from cart' }),
    )

    expect(
      screen.getByText(
        'Discount coupon FURNITURE20 does not apply to any items in your cart.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByTestId('cart-discount')).not.toBeInTheDocument()
    expect(screen.getByTestId('cart-total')).toHaveTextContent('£95.99')
  })

  it('reports an unknown coupon code', async () => {
    const user = userEvent.setup()
    renderDialog([item()], 'GB', 20, false, [
      { code: 'ALL25', discountPercentage: 25, category: null },
    ])

    await user.type(screen.getByLabelText('Discount coupon'), 'NOPE')
    await user.tab()

    expect(
      screen.getByText('That discount coupon code is not valid.'),
    ).toBeInTheDocument()
    expect(screen.queryByTestId('cart-discount')).not.toBeInTheDocument()
    expect(screen.getByTestId('cart-total')).toHaveTextContent('£95.99')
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
        'Items not available in Ireland are excluded from the order.',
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
      screen.queryByText(/excluded from the order/),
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
    expect(onQuantityChange).toHaveBeenCalledWith('1', 2)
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
        appliedCouponCode={null}
        onAppliedCouponCodeChange={() => {}}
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
