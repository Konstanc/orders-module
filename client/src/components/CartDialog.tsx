import { useId } from 'react'
import { getCountryName, type CountryCode } from '../lib/countries'
import {
  getCartItemCount,
  getCartTotalMinor,
  type CartItem,
} from '../lib/cart'
import {
  formatPriceMinor,
  getPriceMinorForCountry,
} from '../lib/products'
import ModalDialog from './ModalDialog'

type CartDialogProps = {
  items: readonly CartItem[]
  country: CountryCode
  onClose: () => void
  onRemoveItem: (productId: string) => void
  onQuantityChange: (productId: string, quantity: number) => void
  onClear: () => void
}

function CartDialog({
  items,
  country,
  onClose,
  onRemoveItem,
  onQuantityChange,
  onClear,
}: CartDialogProps) {
  const titleId = useId()
  const itemCount = getCartItemCount(items)
  const totalMinor = getCartTotalMinor(items, country)
  const countryName = getCountryName(country)
  const pricedLineCount = items.filter(
    (item) => getPriceMinorForCountry(item, country) !== null,
  ).length
  const hasUnpricedLines = pricedLineCount < items.length
  const totalUnavailable = items.length > 0 && pricedLineCount === 0

  return (
    <ModalDialog
      labelledBy={titleId}
      onClose={onClose}
      panelClassName="max-w-lg"
    >
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2
            id={titleId}
            className="text-base font-semibold tracking-tight text-gray-900"
          >
            Shopping cart
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            {itemCount} {itemCount === 1 ? 'item' : 'items'}
          </p>
        </div>
        <button
          type="button"
          aria-label="Close shopping cart"
          onClick={onClose}
          className="-mr-1 -mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-lg leading-none text-gray-500 hover:bg-gray-100 hover:text-gray-900"
        >
          ×
        </button>
      </div>

      {items.length === 0 ? (
        <>
          <div className="rounded border border-gray-200 bg-gray-50 p-8 text-center">
            <p className="text-sm text-gray-500">
              Your shopping cart is empty.
            </p>
          </div>
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-sm bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-700"
            >
              Continue shopping
            </button>
          </div>
        </>
      ) : (
        <>
          <ul className="divide-y divide-gray-100">
            {items.map((item) => {
              const unitPriceMinor = getPriceMinorForCountry(item, country)
              const linePriceMinor =
                unitPriceMinor === null
                  ? null
                  : unitPriceMinor * item.quantity

              return (
                <li
                  key={item.productId}
                  className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-gray-900">
                      {item.name}
                    </p>
                    <p className="mt-0.5 text-xs text-gray-500">
                      {unitPriceMinor === null
                        ? `Not available in ${countryName}`
                        : `${formatPriceMinor(unitPriceMinor, country)} each`}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <div className="flex items-center rounded-sm border border-gray-200">
                      <button
                        type="button"
                        aria-label={`Decrease quantity of ${item.name}`}
                        onClick={() =>
                          onQuantityChange(item.productId, item.quantity - 1)
                        }
                        disabled={item.quantity <= 1}
                        className="flex h-7 w-7 items-center justify-center text-sm text-gray-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:text-gray-300"
                      >
                        -
                      </button>
                      <span className="min-w-8 text-center text-sm font-medium tabular-nums text-gray-900">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase quantity of ${item.name}`}
                        onClick={() =>
                          onQuantityChange(item.productId, item.quantity + 1)
                        }
                        disabled={item.quantity >= item.maxQuantity}
                        className="flex h-7 w-7 items-center justify-center text-sm text-gray-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:text-gray-300"
                      >
                        +
                      </button>
                    </div>

                    <span className="w-20 text-right text-sm font-semibold text-gray-900">
                      {linePriceMinor === null
                        ? 'Not available'
                        : formatPriceMinor(linePriceMinor, country)}
                    </span>

                    <button
                      type="button"
                      aria-label={`Remove ${item.name} from cart`}
                      onClick={() => onRemoveItem(item.productId)}
                      className="rounded-sm px-1.5 py-1 text-xs font-medium text-gray-500 hover:bg-gray-100 hover:text-red-700"
                    >
                      Remove
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>

          <div className="mt-3 flex items-center justify-between border-t border-gray-200 pt-3">
            <span className="text-sm font-medium text-gray-900">Total</span>
            <span
              data-testid="cart-total"
              className="text-right text-sm font-semibold text-gray-900"
            >
              {totalUnavailable
                ? `Not available in ${countryName}`
                : formatPriceMinor(totalMinor, country)}
            </span>
          </div>

          {hasUnpricedLines && !totalUnavailable && (
            <p className="mt-2 text-xs text-gray-500">
              Items not available in {countryName} are excluded from the total.
            </p>
          )}

          <div className="mt-4 flex justify-between gap-2">
            <button
              type="button"
              onClick={onClear}
              className="rounded-sm border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50"
            >
              Clear cart
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-sm bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-700"
            >
              Continue shopping
            </button>
          </div>
        </>
      )}
    </ModalDialog>
  )
}

export default CartDialog
