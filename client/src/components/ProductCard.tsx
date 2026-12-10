import type { Product } from '../api/products'
import { getCountry, type CountryCode } from '../lib/countries'
import { getPriceMinorForCountry } from '../lib/products'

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

function formatPrice(product: Product, country: CountryCode) {
  const priceMinor = getPriceMinorForCountry(product, country)

  return priceMinor === null
    ? 'Price on request'
    : getPriceFormatter(country).format(priceMinor / 100)
}

type ProductCardProps = {
  product: Product
  country: CountryCode
}

function ProductCard({ product, country }: ProductCardProps) {
  const inStock = product.inStock > 0

  return (
    <li className="flex flex-col rounded border border-gray-200 bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-sm font-semibold text-gray-900">{product.name}</h2>
        {product.category && (
          <span className="shrink-0 rounded-sm bg-gray-100 px-2 py-0.5 text-xs capitalize text-gray-600">
            {product.category}
          </span>
        )}
      </div>

      <p className="mt-2 flex-1 text-sm leading-relaxed text-gray-600">
        {product.shortDescription}
      </p>

      <div className="mt-4 flex items-end justify-between gap-3 border-t border-gray-100 pt-3">
        <span className="text-sm font-semibold text-gray-900">
          {formatPrice(product, country)}
        </span>
        <span
          className={`text-xs ${
            inStock
              ? 'text-green-700'
              : product.allowSellingWhenOutOfStock
                ? 'text-amber-700'
                : 'text-gray-500'
          }`}
        >
          {inStock
            ? `In stock (${product.inStock})`
            : product.allowSellingWhenOutOfStock
              ? 'Available to order'
              : 'Out of stock'}
        </span>
      </div>
    </li>
  )
}

export function ProductCardSkeleton() {
  return (
    <li className="animate-pulse rounded border border-gray-200 bg-white p-5">
      <div className="h-4 w-2/3 rounded bg-gray-200" />
      <div className="mt-3 h-3 w-full rounded bg-gray-100" />
      <div className="mt-2 h-3 w-4/5 rounded bg-gray-100" />
      <div className="mt-4 flex justify-between border-t border-gray-100 pt-3">
        <div className="h-4 w-20 rounded bg-gray-200" />
        <div className="h-4 w-16 rounded bg-gray-100" />
      </div>
    </li>
  )
}

export default ProductCard
