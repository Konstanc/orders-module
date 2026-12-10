import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { fetchProducts, type Product } from '../api/products'
import ProductCard, { ProductCardSkeleton } from '../components/ProductCard'
import type { CountryCode } from '../lib/countries'
import { getCountryName } from '../lib/countries'
import {
  categoryFilters,
  DEFAULT_CATEGORY,
  DEFAULT_SORT,
  filterProductsByCategory,
  getActiveCategory,
  getActiveSort,
  hasPriceForCountry,
  isSortOption,
  sortOptions,
  sortProducts,
  type CategoryFilter,
  type SortOption,
} from '../lib/products'

function ProductsPage({
  country,
  vatPercent,
  onAddToCart,
}: {
  country: CountryCode
  vatPercent: number | null
  onAddToCart: (product: Product) => void
}) {
  const {
    data: products,
    isPending,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['products'],
    queryFn: ({ signal }) => fetchProducts({ signal, availableOnly: true }),
  })
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedCategory = getActiveCategory(searchParams.get('category'))
  const selectedSort = getActiveSort(searchParams.get('sort'))

  const countryProducts = products?.filter((product) =>
    hasPriceForCountry(product, country),
  )

  const visibleProducts = countryProducts
    ? sortProducts(
        filterProductsByCategory(countryProducts, selectedCategory),
        selectedSort,
        country,
      )
    : undefined

  function selectCategory(category: CategoryFilter) {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)

        if (category === DEFAULT_CATEGORY) {
          next.delete('category')
        } else {
          next.set('category', category)
        }

        return next
      },
      // Filters are a view state, not a navigation step: don't grow history.
      { replace: true },
    )
  }

  function selectSort(sort: SortOption) {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)

        if (sort === DEFAULT_SORT) {
          next.delete('sort')
        } else {
          next.set('sort', sort)
        }

        return next
      },
      { replace: true },
    )
  }

  return (
    <section aria-busy={isPending}>
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-gray-900">
            Products
          </h1>
        </div>

        {visibleProducts && (
          <span className="text-sm text-gray-500">
            {visibleProducts.length}{' '}
            {visibleProducts.length === 1 ? 'product' : 'products'}
          </span>
        )}
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium tracking-wide text-gray-500 uppercase">
            Category
          </span>
          <div
            role="group"
            aria-label="Category filter"
            className="flex flex-wrap gap-1"
          >
            {categoryFilters.map((filter) => {
              const isSelected = filter.value === selectedCategory

              return (
                <button
                  key={filter.value}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => selectCategory(filter.value)}
                  className={`rounded-sm border px-3 py-1 text-xs font-medium ${
                    isSelected
                      ? 'border-gray-900 bg-gray-900 text-white'
                      : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  {filter.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="product-sort"
            className="text-xs font-medium tracking-wide text-gray-500 uppercase"
          >
            Sort
          </label>
          <select
            id="product-sort"
            value={selectedSort}
            onChange={(event) => {
              if (isSortOption(event.target.value)) {
                selectSort(event.target.value)
              }
            }}
            className="rounded-sm border border-gray-200 bg-white px-2 py-1 text-xs font-medium text-gray-700"
          >
            {sortOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isPending && (
        <>
          <p role="status" className="sr-only">
            Loading products…
          </p>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => (
              <ProductCardSkeleton key={index} />
            ))}
          </ul>
        </>
      )}

      {isError && (
        <div
          role="alert"
          className="rounded border border-red-200 bg-red-50 p-5"
        >
          <p className="text-sm font-medium text-red-800">
            Could not load products.
          </p>
          <p className="mt-1 text-sm text-red-700">{error.message}</p>
          <button
            type="button"
            onClick={() => refetch()}
            className="mt-3 rounded-sm bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-700"
          >
            Try again
          </button>
        </div>
      )}

      {products && products.length === 0 && (
        <div className="rounded border border-gray-200 bg-white p-8 text-center">
          <p className="text-sm text-gray-500">No products available yet.</p>
        </div>
      )}

      {products &&
        products.length > 0 &&
        countryProducts &&
        countryProducts.length === 0 && (
          <div className="rounded border border-gray-200 bg-white p-8 text-center">
            <p className="text-sm text-gray-500">
              No products available for {getCountryName(country)}.
            </p>
          </div>
        )}

      {countryProducts &&
        countryProducts.length > 0 &&
        visibleProducts &&
        visibleProducts.length === 0 && (
          <div className="rounded border border-gray-200 bg-white p-8 text-center">
            <p className="text-sm text-gray-500">
              No products in this category.
            </p>
          </div>
        )}

      {visibleProducts && visibleProducts.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleProducts.map((product) => (
            <ProductCard
              key={product.id}
              vatPercent={vatPercent}
              product={product}
              country={country}
              onAddToCart={onAddToCart}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

export default ProductsPage
