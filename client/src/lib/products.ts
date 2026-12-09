import type { Category, Product } from '../api/products'

export const categoryFilters = [
  { value: 'all', label: 'All' },
  { value: 'furniture', label: 'Furniture' },
  { value: 'electronics', label: 'Electronics' },
] as const

export type CategoryFilter = (typeof categoryFilters)[number]['value']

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

export function isSortOption(value: string | null): value is SortOption {
  return sortOptions.some((option) => option.value === value)
}

export function getActiveSort(value: string | null): SortOption {
  return isSortOption(value) ? value : DEFAULT_SORT
}

/**
 * Approximate EUR-to-GBP rate used *only* to order products that are priced in
 * different currencies (e.g. 8900 EUR cents -> 7565 GBP cents). It never
 * affects the displayed prices; replace it with a real rate source if price
 * sorting of mixed-currency catalogues becomes important.
 */
export const EUR_TO_GBP_RATE = 0.85

/** Sale price in GBP minor units, or `null` when the product has no price. */
export function getSortPriceMinor(product: Product): number | null {
  const prices = product.prices

  if (!prices) {
    return null
  }

  if (prices.gbpMinor !== null) {
    return prices.gbpMinor
  }

  if (prices.eurMinor !== null) {
    return Math.round(prices.eurMinor * EUR_TO_GBP_RATE)
  }

  return null
}

export function compareProducts(
  a: Product,
  b: Product,
  sort: SortOption,
): number {
  if (sort === 'name-asc') {
    return a.name.localeCompare(b.name)
  }

  if (sort === 'name-desc') {
    return b.name.localeCompare(a.name)
  }

  const aPrice = getSortPriceMinor(a)
  const bPrice = getSortPriceMinor(b)

  // Products without a price always sort last, in both directions.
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
): Product[] {
  return products.slice().sort((a, b) => compareProducts(a, b, sort))
}

export function filterProductsByCategory(
  products: readonly Product[],
  category: CategoryFilter,
): Product[] {
  return category === DEFAULT_CATEGORY
    ? products.slice()
    : products.filter((product) => product.category === category)
}
