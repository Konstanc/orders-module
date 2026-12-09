import type {
  Category,
  Product,
  ProductPrices,
} from '../../../server/src/products/product.contract'

// The contract lives next to the server so both sides cannot drift apart.
export type { Category, Product, ProductPrices }

const API_BASE_URL = import.meta.env.VITE_API_URL ?? '/api'

/** Error carries the HTTP status so callers can tell retryable failures apart. */
export class ProductsApiError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`Failed to load products (${status})`)
    this.name = 'ProductsApiError'
    this.status = status
  }
}

export type FetchProductsOptions = {
  signal?: AbortSignal
  /**
   * The API hides products that cannot be sold by default, so the catalogue
   * uses the default to show only products that are currently sellable.
   */
  availableOnly?: boolean
}

export async function fetchProducts({
  signal,
  availableOnly = true,
}: FetchProductsOptions = {}): Promise<Product[]> {
  const query = availableOnly ? '' : '?availableOnly=false'
  const response = await fetch(`${API_BASE_URL}/products${query}`, { signal })

  if (!response.ok) {
    throw new ProductsApiError(response.status)
  }

  return (await response.json()) as Product[]
}
