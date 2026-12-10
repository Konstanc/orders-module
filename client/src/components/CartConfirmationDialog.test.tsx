import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Product } from '../api/products'
import CartConfirmationDialog from './CartConfirmationDialog'

const product: Product = {
  id: '1',
  name: 'Aurora Smart Speaker',
  shortDescription: 'Room-filling smart speaker with voice assistant support.',
  inStock: 10,
  allowSellingWhenOutOfStock: false,
  category: 'electronics',
  prices: { gbpMinor: 7999, eurMinor: 8999 },
}

function renderDialog(
  overrides: { quantityInCart?: number; vatPercent?: number | null } = {},
) {
  const handlers = {
    onClose: vi.fn(),
    onViewCart: vi.fn(),
  }

  render(
    <CartConfirmationDialog
      product={product}
      quantityInCart={overrides.quantityInCart ?? 1}
      country="GB"
      vatPercent={
        overrides.vatPercent === undefined ? 20 : overrides.vatPercent
      }
      {...handlers}
    />,
  )

  return handlers
}

describe('CartConfirmationDialog', () => {
  it('confirms which product was added and its quantity in the cart', () => {
    renderDialog({ quantityInCart: 2 })

    expect(screen.getByRole('dialog')).toHaveAccessibleName('Added to cart')
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'Aurora Smart Speaker was added to your shopping cart.',
    )
    expect(screen.getByText('Quantity in cart')).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument()
    expect(screen.getByText('£79.99')).toBeInTheDocument()
  })

  it('shows the price with and without VAT', () => {
    renderDialog()

    expect(screen.getByText('Price per item (ex VAT)')).toBeInTheDocument()
    expect(screen.getByText('VAT per item (20%)')).toBeInTheDocument()
    expect(screen.getByText('£16.00')).toBeInTheDocument()
    expect(screen.getByText('Price per item (inc VAT)')).toBeInTheDocument()
    expect(screen.getByText('£95.99')).toBeInTheDocument()
  })

  it('hides the VAT rows while the rate is unavailable', () => {
    renderDialog({ vatPercent: null })

    expect(screen.getByText('Price per item (ex VAT)')).toBeInTheDocument()
    expect(screen.queryByText(/VAT per item \(/)).not.toBeInTheDocument()
    expect(
      screen.queryByText('Price per item (inc VAT)'),
    ).not.toBeInTheDocument()
  })

  it('opens the cart', async () => {
    const user = userEvent.setup()
    const { onViewCart, onClose } = renderDialog()

    await user.click(screen.getByRole('button', { name: 'View cart' }))

    expect(onViewCart).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('continues shopping without opening the cart', async () => {
    const user = userEvent.setup()
    const { onViewCart, onClose } = renderDialog()

    await user.click(
      screen.getByRole('button', { name: 'Continue shopping' }),
    )

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onViewCart).not.toHaveBeenCalled()
  })

  it('closes with the close button and Escape', async () => {
    const user = userEvent.setup()
    const { onClose } = renderDialog()

    await user.click(
      screen.getByRole('button', {
        name: 'Close add to cart confirmation',
      }),
    )
    expect(onClose).toHaveBeenCalledTimes(1)

    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('shows the price in the selected country currency', () => {
    render(
      <CartConfirmationDialog
        product={product}
        quantityInCart={1}
        country="IE"
        vatPercent={23}
        onClose={() => {}}
        onViewCart={() => {}}
      />,
    )

    expect(screen.getByText('€89.99')).toBeInTheDocument()
    expect(screen.getByText('€110.69')).toBeInTheDocument()
  })
})
