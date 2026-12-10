import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Product } from '../api/products'
import ProductCard from './ProductCard'

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: '1',
    name: 'Aurora Smart Speaker',
    shortDescription: 'Room-filling smart speaker with voice assistant support.',
    inStock: 10,
    allowSellingWhenOutOfStock: false,
    category: 'electronics',
    prices: { gbpMinor: 7999, eurMinor: 8999 },
    ...overrides,
  }
}

function renderCard(
  item = product(),
  onAddToCart = vi.fn(),
  country: 'GB' | 'IE' = 'GB',
  vatPercent: number | null = country === 'IE' ? 23 : 20,
) {
  render(
    <ProductCard
      product={item}
      country={country}
      vatPercent={vatPercent}
      onAddToCart={onAddToCart}
    />,
  )

  return { onAddToCart }
}

describe('ProductCard', () => {
  it('formats the price in the selected country currency', () => {
    const item = product()
    const { rerender } = render(
      <ProductCard
        product={item}
        country="GB"
        vatPercent={20}
        onAddToCart={() => {}}
      />,
    )

    expect(screen.getByText('£79.99')).toBeInTheDocument()

    rerender(
      <ProductCard
        product={item}
        country="IE"
        vatPercent={23}
        onAddToCart={() => {}}
      />,
    )

    expect(screen.getByText('€89.99')).toBeInTheDocument()
    expect(screen.queryByText(/£/)).not.toBeInTheDocument()
  })

  it('shows the price with and without VAT for the selected country', () => {
    renderCard(product(), vi.fn(), 'GB', 20)

    expect(screen.getByText('£79.99')).toBeInTheDocument()
    expect(screen.getByText('ex VAT')).toBeInTheDocument()
    expect(screen.getByText('£95.99')).toBeInTheDocument()
    expect(screen.getByText('incl. VAT (20%)')).toBeInTheDocument()
  })

  it('uses the selected country VAT rate', () => {
    renderCard(product(), vi.fn(), 'IE', 23)

    expect(screen.getByText('€89.99')).toBeInTheDocument()
    expect(screen.getByText('€110.69')).toBeInTheDocument()
    expect(screen.getByText('incl. VAT (23%)')).toBeInTheDocument()
  })

  it('omits the VAT price while the rate is unavailable', () => {
    renderCard(product(), vi.fn(), 'GB', null)

    expect(screen.getByText('£79.99')).toBeInTheDocument()
    expect(screen.getByText('ex VAT')).toBeInTheDocument()
    expect(screen.queryByText(/incl\. VAT/)).not.toBeInTheDocument()
  })

  it('falls back to a request price when the currency is missing', () => {
    render(
      <ProductCard
        product={product({ prices: { gbpMinor: 7999, eurMinor: null } })}
        country="IE"
        vatPercent={23}
        onAddToCart={() => {}}
      />,
    )

    expect(screen.getByText('Price on request')).toBeInTheDocument()
    expect(screen.queryByText('ex VAT')).not.toBeInTheDocument()
    expect(screen.queryByText(/incl\. VAT/)).not.toBeInTheDocument()
  })

  it('disables adding a product that has no price for the country', () => {
    renderCard(
      product({ prices: { gbpMinor: 7999, eurMinor: null } }),
      vi.fn(),
      'IE',
    )

    expect(screen.getByRole('button', { name: 'Add to cart' })).toBeDisabled()
  })

  it('adds the product to the cart', async () => {
    const user = userEvent.setup()
    const item = product()
    const { onAddToCart } = renderCard(item)

    await user.click(screen.getByRole('button', { name: 'Add to cart' }))

    expect(onAddToCart).toHaveBeenCalledWith(item)
  })

  it('allows ordering a product that is out of stock but sellable', () => {
    renderCard(product({ inStock: 0, allowSellingWhenOutOfStock: true }))

    expect(screen.getByText('Available to order')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add to cart' })).toBeEnabled()
  })

  it('disables adding a product that is out of stock and not sellable', () => {
    renderCard(product({ inStock: 0, allowSellingWhenOutOfStock: false }))

    expect(screen.getByText('Out of stock')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add to cart' })).toBeDisabled()
  })
})
