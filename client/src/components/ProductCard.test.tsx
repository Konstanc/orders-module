import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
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

describe('ProductCard', () => {
  it('formats the price in the selected country currency', () => {
    const item = product()
    const { rerender } = render(<ProductCard product={item} country="GB" />)

    expect(screen.getByText('£79.99')).toBeInTheDocument()

    rerender(<ProductCard product={item} country="IE" />)

    expect(screen.getByText('€89.99')).toBeInTheDocument()
    expect(screen.queryByText(/£/)).not.toBeInTheDocument()
  })

  it('falls back to a request price when the currency is missing', () => {
    render(
      <ProductCard
        product={product({ prices: { gbpMinor: 7999, eurMinor: null } })}
        country="IE"
      />,
    )

    expect(screen.getByText('Price on request')).toBeInTheDocument()
  })
})
