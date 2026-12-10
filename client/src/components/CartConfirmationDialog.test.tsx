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

function renderDialog(overrides: { quantityInCart?: number } = {}) {
  const handlers = {
    onClose: vi.fn(),
    onViewCart: vi.fn(),
  }

  render(
    <CartConfirmationDialog
      product={product}
      quantityInCart={overrides.quantityInCart ?? 1}
      country="GB"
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
        onClose={() => {}}
        onViewCart={() => {}}
      />,
    )

    expect(screen.getByText('€89.99')).toBeInTheDocument()
  })
})
