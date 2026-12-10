import type { Product } from '../api/products'
import type { CountryCode } from '../lib/countries'
import {
  formatPriceMinor,
  getPriceMinorForCountry,
  hasPriceForCountry,
} from '../lib/products'
import { calculateVat } from '../lib/vat'

type ProductCardProps = {
  product: Product
  country: CountryCode
  vatPercent: number | null
  onAddToCart: (product: Product) => void
}

function ProductCard({
  product,
  country,
  vatPercent,
  onAddToCart,
}: ProductCardProps) {
  const inStock = product.inStock > 0
  const priceMinor = getPriceMinorForCountry(product, country)
  const hasPrice = priceMinor !== null
  const vatAmounts =
    priceMinor !== null && vatPercent !== null
      ? calculateVat(priceMinor, vatPercent)
      : null
  const canAddToCart =
    (inStock || product.allowSellingWhenOutOfStock) &&
    hasPriceForCountry(product, country)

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
        <div className="flex flex-col">
          <span className="flex items-baseline gap-1">
            <span className="text-sm font-semibold text-gray-900">
              {formatPriceMinor(priceMinor, country)}
            </span>
            {hasPrice && (
              <span className="text-xs text-gray-500">ex VAT</span>
            )}
          </span>
          {vatAmounts !== null && vatPercent !== null && (
            <span className="mt-0.5 flex items-baseline gap-1 text-xs text-gray-500">
              <span>{formatPriceMinor(vatAmounts.grossMinor, country)}</span>
              <span>incl. VAT ({vatPercent}%)</span>
            </span>
          )}
        </div>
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

      <button
        type="button"
        onClick={() => onAddToCart(product)}
        disabled={!canAddToCart}
        className="mt-3 w-full rounded-sm bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-500"
      >
        Add to cart
      </button>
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
      <div className="mt-3 h-7 w-full rounded bg-gray-100" />
    </li>
  )
}

export default ProductCard
