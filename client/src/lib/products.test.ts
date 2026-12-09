import { describe, expect, it } from 'vitest'
import type { Product } from '../api/products'
import {
  compareProducts,
  EUR_TO_GBP_RATE,
  filterProductsByCategory,
  getActiveCategory,
  getActiveSort,
  getSortPriceMinor,
  isCategoryFilter,
  isSortOption,
  sortProducts,
} from './products'

function product(
  name: string,
  prices: Product['prices'],
  category: Product['category'] = 'furniture',
): Product {
  return {
    id: name,
    name,
    shortDescription: '',
    inStock: 1,
    allowSellingWhenOutOfStock: false,
    category,
    prices,
  }
}

describe('URL parameter guards', () => {
  it('accepts known categories and rejects anything else', () => {
    expect(isCategoryFilter('furniture')).toBe(true)
    expect(isCategoryFilter('all')).toBe(true)
    expect(isCategoryFilter('toys')).toBe(false)
    expect(isCategoryFilter(null)).toBe(false)
  })

  it('falls back to the default category', () => {
    expect(getActiveCategory('electronics')).toBe('electronics')
    expect(getActiveCategory('toys')).toBe('all')
    expect(getActiveCategory(null)).toBe('all')
  })

  it('accepts known sortings and rejects anything else', () => {
    expect(isSortOption('price-desc')).toBe(true)
    expect(isSortOption('cheapest')).toBe(false)
    expect(isSortOption(null)).toBe(false)
  })

  it('falls back to the default sorting', () => {
    expect(getActiveSort('price-asc')).toBe('price-asc')
    expect(getActiveSort('cheapest')).toBe('name-asc')
    expect(getActiveSort(null)).toBe('name-asc')
  })
})

describe('getSortPriceMinor', () => {
  it('returns null when there is no price', () => {
    expect(getSortPriceMinor(product('none', null))).toBeNull()
    expect(
      getSortPriceMinor(product('empty', { gbpMinor: null, eurMinor: null })),
    ).toBeNull()
  })

  it('prefers GBP when both currencies are present', () => {
    expect(
      getSortPriceMinor(product('both', { gbpMinor: 1000, eurMinor: 2000 })),
    ).toBe(1000)
  })

  it('converts EUR-only prices to comparable GBP minor units', () => {
    expect(
      getSortPriceMinor(product('eur', { gbpMinor: null, eurMinor: 8900 })),
    ).toBe(Math.round(8900 * EUR_TO_GBP_RATE))
  })

  it('keeps a zero price instead of treating it as missing', () => {
    expect(getSortPriceMinor(product('free', { gbpMinor: 0, eurMinor: null }))).toBe(0)
  })
})

describe('compareProducts', () => {
  it('orders mixed-currency prices by their GBP equivalent', () => {
    const gbpOnly = product('GBP only', { gbpMinor: 10000, eurMinor: null })
    const eurOnly = product('EUR only', { gbpMinor: null, eurMinor: 5000 })

    expect(compareProducts(gbpOnly, eurOnly, 'price-asc')).toBeGreaterThan(0)
    expect(compareProducts(eurOnly, gbpOnly, 'price-asc')).toBeLessThan(0)
  })

  it('sorts products without a price last in both directions', () => {
    const priced = product('Priced', { gbpMinor: 1000, eurMinor: null })
    const unpriced = product('Unpriced', null)

    expect(compareProducts(priced, unpriced, 'price-asc')).toBeLessThan(0)
    expect(compareProducts(unpriced, priced, 'price-asc')).toBeGreaterThan(0)
    expect(compareProducts(priced, unpriced, 'price-desc')).toBeLessThan(0)
    expect(compareProducts(unpriced, priced, 'price-desc')).toBeGreaterThan(0)
  })
})

describe('sortProducts', () => {
  const items = [
    product('Beta', { gbpMinor: 2000, eurMinor: null }),
    product('Alpha', { gbpMinor: 5000, eurMinor: null }),
    product('Gamma', null),
  ]

  it('sorts by name', () => {
    expect(sortProducts(items, 'name-desc').map((item) => item.name)).toEqual([
      'Gamma',
      'Beta',
      'Alpha',
    ])
  })

  it('sorts by price with unpriced products last', () => {
    expect(sortProducts(items, 'price-asc').map((item) => item.name)).toEqual([
      'Beta',
      'Alpha',
      'Gamma',
    ])
  })

  it('does not mutate the source array', () => {
    const source = items.slice()
    sortProducts(items, 'price-desc')

    expect(items).toEqual(source)
  })
})

describe('filterProductsByCategory', () => {
  const items = [
    product('Chair', { gbpMinor: 100, eurMinor: null }, 'furniture'),
    product('Speaker', { gbpMinor: 100, eurMinor: null }, 'electronics'),
    product('Unknown', { gbpMinor: 100, eurMinor: null }, null),
  ]

  it('returns everything for the default category', () => {
    expect(filterProductsByCategory(items, 'all')).toHaveLength(3)
  })

  it('keeps only matching categories', () => {
    expect(
      filterProductsByCategory(items, 'electronics').map((item) => item.name),
    ).toEqual(['Speaker'])
  })
})
