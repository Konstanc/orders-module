import type { Product } from '../api/products'

const gbpFormatter = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'GBP',
})

const eurFormatter = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'EUR',
})

function formatPrices(product: Product) {
  if (!product.prices) {
    return 'Price on request'
  }

  const { gbpMinor, eurMinor } = product.prices
  const parts: string[] = []

  if (gbpMinor !== null) {
    parts.push(gbpFormatter.format(gbpMinor / 100))
  }

  if (eurMinor !== null) {
    parts.push(eurFormatter.format(eurMinor / 100))
  }

  return parts.length > 0 ? parts.join(' · ') : 'Price on request'
}

function ProductCard({ product }: { product: Product }) {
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
          {formatPrices(product)}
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
