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
import { calculateVat } from '../lib/vat'
import ModalDialog from './ModalDialog'

type CartDialogProps = {
  items: readonly CartItem[]
  country: CountryCode
  vatPercent: number | null
  isVatPending: boolean
  onClose: () => void
  onRemoveItem: (productId: string) => void
  onQuantityChange: (productId: string, quantity: number) => void
  onClear: () => void
  onPlaceOrder: () => void
}

function CartDialog({
  items,
  country,
  vatPercent,
  isVatPending,
  onClose,
  onRemoveItem,
  onQuantityChange,
  onClear,
  onPlaceOrder,
}: CartDialogProps) {
  const titleId = useId()
  const itemCount = getCartItemCount(items)
  const totalMinor = getCartTotalMinor(items, country)
  // Sum the VAT of each line so the total matches the line prices shown below.
  const totalVatMinor =
    vatPercent === null
      ? null
      : items.reduce((total, item) => {
          const unitPriceMinor = getPriceMinorForCountry(item, country)

          return unitPriceMinor === null
            ? total
            : total +
                calculateVat(unitPriceMinor * item.quantity, vatPercent)
                  .vatMinor
        }, 0)
  const totalVatAmounts =
    totalVatMinor === null
      ? null
      : {
          netMinor: totalMinor,
          vatMinor: totalVatMinor,
          grossMinor: totalMinor + totalVatMinor,
        }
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
                    {unitPriceMinor === null ? (
                      <p className="mt-0.5 text-xs text-gray-500">
                        Not available in {countryName}
                      </p>
                    ) : (
                      <p className="mt-0.5 flex items-baseline gap-1 text-xs text-gray-500">
                        <span>
                          {formatPriceMinor(unitPriceMinor, country)} each
                        </span>
                        <span>ex VAT</span>
                      </p>
                    )}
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

                    <div className="w-24 text-right">
                      {linePriceMinor === null ? (
                        <span className="text-sm font-semibold text-gray-900">
                          Not available
                        </span>
                      ) : (
                        <span className="block text-sm font-semibold text-gray-900">
                          {formatPriceMinor(linePriceMinor, country)}
                        </span>
                      )}
                    </div>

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

          <div className="mt-3 border-t border-gray-200 pt-3">
            {totalUnavailable ? (
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-gray-900">
                  Total
                </span>
                <span
                  data-testid="cart-total"
                  className="text-right text-sm font-semibold text-gray-900"
                >
                  Not available in {countryName}
                </span>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-gray-600">
                    Subtotal (ex VAT)
                  </span>
                  <span
                    data-testid="cart-subtotal"
                    className="text-right text-sm font-medium text-gray-900"
                  >
                    {formatPriceMinor(totalMinor, country)}
                  </span>
                </div>
                {totalVatAmounts !== null && vatPercent !== null && (
                  <div className="mt-1 flex items-center justify-between">
                    <span className="text-sm text-gray-600">
                      VAT ({vatPercent}%)
                    </span>
                    <span
                      data-testid="cart-vat"
                      className="text-right text-sm font-medium text-gray-900"
                    >
                      {formatPriceMinor(totalVatAmounts.vatMinor, country)}
                    </span>
                  </div>
                )}
                <div className="mt-1 flex items-center justify-between border-t border-gray-100 pt-1">
                  <span className="text-sm font-semibold text-gray-900">
                    {totalVatAmounts !== null
                      ? 'Total (inc VAT)'
                      : isVatPending
                        ? 'Total'
                        : 'Total (ex VAT)'}
                  </span>
                  <span
                    data-testid="cart-total"
                    className="text-right text-base font-semibold text-gray-900"
                  >
                    {totalVatAmounts !== null
                      ? formatPriceMinor(totalVatAmounts.grossMinor, country)
                      : isVatPending
                        ? '—'
                        : formatPriceMinor(totalMinor, country)}
                  </span>
                </div>
              </>
            )}
          </div>

          {vatPercent === null && !totalUnavailable && (
            <p className="mt-2 text-xs text-gray-500">
              {isVatPending
                ? 'Calculating VAT…'
                : 'VAT is unavailable, so the total excludes it.'}
            </p>
          )}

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
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-sm border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50"
              >
                Continue shopping
              </button>
              {!totalUnavailable && (
                <button
                  type="button"
                  onClick={onPlaceOrder}
                  disabled={isVatPending}
                  className="rounded-sm bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Place order
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </ModalDialog>
  )
}

export default CartDialog
