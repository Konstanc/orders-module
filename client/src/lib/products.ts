import type { Category, Product, ProductPrices } from '../api/products'
import {
  getCountry,
  type CountryCode,
  type CountryCurrency,
} from './countries'

export const productCategories = [
  { value: 'furniture', label: 'Furniture' },
  { value: 'electronics', label: 'Electronics' },
] as const

export const categoryFilters = [
  { value: 'all', label: 'All' },
  ...productCategories,
] as const

export type CategoryFilter = (typeof categoryFilters)[number]['value']

/** Narrows a stored or external value to a published product category. */
export function isProductCategory(value: unknown): value is Category {
  return productCategories.some((category) => category.value === value)
}

/**
 * Compile-time guard: every category published in the API contract must have a
 * filter button here, and the buttons must not offer categories the API does
 * not know about. Adding a category to the contract without updating this list
 * fails the type check.
 */
type AssertTrue<T extends true> = T
export type CategoryFiltersMatchContract = AssertTrue<
  [Category] extends [Exclude<CategoryFilter, 'all'>]
    ? [Exclude<CategoryFilter, 'all'>] extends [Category]
      ? true
      : false
    : false
>

export const DEFAULT_CATEGORY: CategoryFilter = 'all'

export function isCategoryFilter(value: string | null): value is CategoryFilter {
  return categoryFilters.some((filter) => filter.value === value)
}

export function getActiveCategory(value: string | null): CategoryFilter {
  return isCategoryFilter(value) ? value : DEFAULT_CATEGORY
}

export const sortOptions = [
  { value: 'name-asc', label: 'Name (A-Z)' },
  { value: 'name-desc', label: 'Name (Z-A)' },
  { value: 'price-asc', label: 'Price (low to high)' },
  { value: 'price-desc', label: 'Price (high to low)' },
] as const

export type SortOption = (typeof sortOptions)[number]['value']

export const DEFAULT_SORT: SortOption = 'name-asc'

/** Maps a country's currency to the matching field of the API price object. */
const priceFieldByCurrency: Record<CountryCurrency, keyof ProductPrices> = {
  GBP: 'gbpMinor',
  EUR: 'eurMinor',
}

const priceFormatters = new Map<CountryCode, Intl.NumberFormat>()

function getPriceFormatter(country: CountryCode) {
  const cached = priceFormatters.get(country)

  if (cached) {
    return cached
  }

  const { locale, currency } = getCountry(country)
  const formatter = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
  })

  priceFormatters.set(country, formatter)
  return formatter
}

/** Formats a minor-unit amount in the selected country's currency. */
export function formatPriceMinor(
  priceMinor: number | null,
  country: CountryCode,
): string {
  return priceMinor === null
    ? 'Price on request'
    : getPriceFormatter(country).format(priceMinor / 100)
}

/** Price of a product in the currency of the selected country, or `null`. */
export function getPriceMinorForCountry(
  product: Pick<Product, 'prices'>,
  country: CountryCode,
): number | null {
  if (!product.prices) {
    return null
  }

  return product.prices[priceFieldByCurrency[getCountry(country).currency]]
}

export function hasPriceForCountry(
  product: Product,
  country: CountryCode,
): boolean {
  return getPriceMinorForCountry(product, country) !== null
}

export function isSortOption(value: string | null): value is SortOption {
  return sortOptions.some((option) => option.value === value)
}

export function getActiveSort(value: string | null): SortOption {
  return isSortOption(value) ? value : DEFAULT_SORT
}

export function compareProducts(
  a: Product,
  b: Product,
  sort: SortOption,
  country: CountryCode,
): number {
  if (sort === 'name-asc') {
    return a.name.localeCompare(b.name)
  }

  if (sort === 'name-desc') {
    return b.name.localeCompare(a.name)
  }

  const aPrice = getPriceMinorForCountry(a, country)
  const bPrice = getPriceMinorForCountry(b, country)

  // Products without a price in the selected currency sort last, both ways.
  if (aPrice === null && bPrice === null) {
    return 0
  }

  if (aPrice === null) {
    return 1
  }

  if (bPrice === null) {
    return -1
  }

  return sort === 'price-asc' ? aPrice - bPrice : bPrice - aPrice
}

export function sortProducts(
  products: readonly Product[],
  sort: SortOption,
  country: CountryCode,
): Product[] {
  return products
    .slice()
    .sort((a, b) => compareProducts(a, b, sort, country))
}

export function filterProductsByCategory(
  products: readonly Product[],
  category: CategoryFilter,
): Product[] {
  return category === DEFAULT_CATEGORY
    ? products.slice()
    : products.filter((product) => product.category === category)
}
