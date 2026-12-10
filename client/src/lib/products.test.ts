import { describe, expect, it } from 'vitest'
import type { Product } from '../api/products'
import {
  compareProducts,
  filterProductsByCategory,
  formatPriceMinor,
  getActiveCategory,
  getActiveSort,
  getPriceMinorForCountry,
  hasPriceForCountry,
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

describe('getPriceMinorForCountry', () => {
  it('returns the price in the selected currency', () => {
    const item = product('Both', { gbpMinor: 1000, eurMinor: 1200 })

    expect(getPriceMinorForCountry(item, 'GB')).toBe(1000)
    expect(getPriceMinorForCountry(item, 'IE')).toBe(1200)
  })

  it('returns null when the selected currency is missing', () => {
    expect(
      getPriceMinorForCountry(
        product('GBP only', { gbpMinor: 1000, eurMinor: null }),
        'IE',
      ),
    ).toBeNull()
    expect(
      getPriceMinorForCountry(
        product('EUR only', { gbpMinor: null, eurMinor: 1200 }),
        'GB',
      ),
    ).toBeNull()
  })

  it('returns null when the product has no prices at all', () => {
    expect(getPriceMinorForCountry(product('None', null), 'GB')).toBeNull()
    expect(getPriceMinorForCountry(product('None', null), 'IE')).toBeNull()
  })
})

describe('hasPriceForCountry', () => {
  it('tells whether the product can be shown for the country', () => {
    const item = product('Both', { gbpMinor: 1000, eurMinor: 1200 })

    expect(hasPriceForCountry(item, 'GB')).toBe(true)
    expect(hasPriceForCountry(item, 'IE')).toBe(true)
    expect(
      hasPriceForCountry(
        product('GBP only', { gbpMinor: 1000, eurMinor: null }),
        'IE',
      ),
    ).toBe(false)
  })
})

describe('formatPriceMinor', () => {
  it('formats an amount in the selected country currency', () => {
    expect(formatPriceMinor(1000, 'GB')).toBe('£10.00')
    expect(formatPriceMinor(1200, 'IE')).toBe('€12.00')
  })

  it('falls back when the amount is missing', () => {
    expect(formatPriceMinor(null, 'GB')).toBe('Price on request')
    expect(formatPriceMinor(null, 'IE')).toBe('Price on request')
  })
})

describe('compareProducts', () => {
  it('orders by the price of the selected country', () => {
    const sterlingHeavy = product('Sterling heavy', {
      gbpMinor: 6000,
      eurMinor: 9000,
    })
    const euroHeavy = product('Euro heavy', { gbpMinor: 7000, eurMinor: 8000 })

    expect(
      compareProducts(sterlingHeavy, euroHeavy, 'price-asc', 'GB'),
    ).toBeLessThan(0)
    expect(
      compareProducts(sterlingHeavy, euroHeavy, 'price-asc', 'IE'),
    ).toBeGreaterThan(0)
  })

  it('only compares prices in the selected currency', () => {
    const gbpOnly = product('GBP only', { gbpMinor: 1000, eurMinor: null })
    const eurOnly = product('EUR only', { gbpMinor: null, eurMinor: 1200 })

    expect(compareProducts(gbpOnly, eurOnly, 'price-asc', 'GB')).toBeLessThan(0)
    expect(compareProducts(gbpOnly, eurOnly, 'price-asc', 'IE')).toBeGreaterThan(
      0,
    )
  })

  it('sorts products without a price in the selected currency last', () => {
    const priced = product('Priced', { gbpMinor: 1000, eurMinor: 1200 })
    const unpriced = product('Unpriced', null)

    expect(compareProducts(priced, unpriced, 'price-asc', 'GB')).toBeLessThan(0)
    expect(compareProducts(unpriced, priced, 'price-asc', 'GB')).toBeGreaterThan(
      0,
    )
    expect(compareProducts(priced, unpriced, 'price-desc', 'IE')).toBeLessThan(
      0,
    )
    expect(
      compareProducts(unpriced, priced, 'price-desc', 'IE'),
    ).toBeGreaterThan(0)
  })
})

describe('sortProducts', () => {
  const items = [
    product('Beta', { gbpMinor: 2000, eurMinor: null }),
    product('Alpha', { gbpMinor: 5000, eurMinor: null }),
    product('Gamma', null),
  ]

  it('sorts by name', () => {
    expect(
      sortProducts(items, 'name-desc', 'GB').map((item) => item.name),
    ).toEqual(['Gamma', 'Beta', 'Alpha'])
  })

  it('sorts by price with unpriced products last', () => {
    expect(
      sortProducts(items, 'price-asc', 'GB').map((item) => item.name),
    ).toEqual(['Beta', 'Alpha', 'Gamma'])
  })

  it('sorts by the price of the selected country', () => {
    const prices = [
      product('Sterling heavy', { gbpMinor: 6000, eurMinor: 9000 }),
      product('Euro heavy', { gbpMinor: 7000, eurMinor: 8000 }),
    ]

    expect(
      sortProducts(prices, 'price-asc', 'GB').map((item) => item.name),
    ).toEqual(['Sterling heavy', 'Euro heavy'])
    expect(
      sortProducts(prices, 'price-asc', 'IE').map((item) => item.name),
    ).toEqual(['Euro heavy', 'Sterling heavy'])
  })

  it('does not mutate the source array', () => {
    const source = items.slice()
    sortProducts(items, 'price-desc', 'GB')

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
