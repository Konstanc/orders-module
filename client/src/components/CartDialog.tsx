import { useId, useState } from 'react'
import type { DiscountCoupon } from '../api/customers'
import { getCountryName, type CountryCode } from '../lib/countries'
import {
  findDiscountCoupon,
  getAvailableDiscountCoupons,
  getCartItemCount,
  getCartTotalMinor,
  getDiscountMinor,
  getItemDiscountMinor,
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
  /** Coupons belonging to the signed-in customer; the API omits expired ones. */
  discountCoupons?: readonly DiscountCoupon[]
  /** Code of the coupon the customer has applied, or null when none is. */
  appliedCouponCode: string | null
  onAppliedCouponCodeChange: (code: string | null) => void
  onClose: () => void
  onRemoveItem: (productId: string) => void
  onQuantityChange: (productId: string, quantity: number) => void
  onClear: () => void
  onPlaceOrder: () => void
  /** True while the create-order request is in flight. */
  isPlacingOrder?: boolean
  /** Server-side validation or transport error from the last placement attempt. */
  placeOrderError?: string | null
}

function CartDialog({
  items,
  country,
  vatPercent,
  isVatPending,
  discountCoupons,
  appliedCouponCode,
  onAppliedCouponCodeChange,
  onClose,
  onRemoveItem,
  onQuantityChange,
  onClear,
  onPlaceOrder,
  isPlacingOrder = false,
  placeOrderError = null,
}: CartDialogProps) {
  const titleId = useId()
  const couponInputId = useId()
  const couponErrorId = useId()
  const couponStatusId = useId()
  const [couponCode, setCouponCode] = useState(appliedCouponCode ?? '')
  const [couponError, setCouponError] = useState<string | null>(null)
  const availableCoupons = getAvailableDiscountCoupons(discountCoupons)
  const appliedCoupon = appliedCouponCode
    ? findDiscountCoupon(availableCoupons, appliedCouponCode)
    : null
  const itemCount = getCartItemCount(items)
  const totalMinor = getCartTotalMinor(items, country)
  // Client-side discount maths is for display only: whatever records the order
  // must revalidate the coupon and recalculate the total on the server.
  const discountMinor = appliedCoupon
    ? getDiscountMinor(items, country, appliedCoupon)
    : 0
  // Show the discount on individual products only when it applies to some of
  // the priced products but not all of them. Otherwise the summary is enough.
  const pricedItems = items.filter(
    (item) => getPriceMinorForCountry(item, country) !== null,
  )
  const showLineDiscounts =
    appliedCoupon?.category != null &&
    pricedItems.some((item) => item.category === appliedCoupon.category) &&
    pricedItems.some((item) => item.category !== appliedCoupon.category)
  const couponAppliesToPricedLine =
    appliedCoupon !== null &&
    pricedItems.some(
      (item) =>
        appliedCoupon.category === null ||
        item.category === appliedCoupon.category,
    )
  const discountedNetMinor = Math.max(0, totalMinor - discountMinor)
  // A coupon that applies to no line, or whose rounded discount is zero on
  // every line, produces no saving and must not block the customer with a
  // request the server will reject.
  const isNoOpCoupon = appliedCoupon !== null && discountMinor === 0
  // VAT is calculated per line after that line's discount and then summed,
  // matching the server. Calculating VAT on the discounted total instead can
  // differ by a minor unit when a discount applies to several lines.
  const totalVatMinor =
    vatPercent === null
      ? null
      : items.reduce((total, item) => {
          const unitPriceMinor = getPriceMinorForCountry(item, country)

          if (unitPriceMinor === null) {
            return total
          }

          const lineSubtotalMinor = unitPriceMinor * item.quantity
          const lineDiscountMinor = appliedCoupon
            ? getItemDiscountMinor(item, country, appliedCoupon)
            : 0
          const taxableMinor = Math.max(
            0,
            lineSubtotalMinor - lineDiscountMinor,
          )

          return total + calculateVat(taxableMinor, vatPercent).vatMinor
        }, 0)
  const totalVatAmounts =
    totalVatMinor === null
      ? null
      : {
          netMinor: discountedNetMinor,
          vatMinor: totalVatMinor,
          grossMinor: discountedNetMinor + totalVatMinor,
        }
  const countryName = getCountryName(country)
  const pricedLineCount = pricedItems.length
  const hasUnpricedLines = pricedLineCount < items.length
  const totalUnavailable = items.length > 0 && pricedLineCount === 0

  function applyCouponCode(code: string) {
    setCouponCode(code)
    onAppliedCouponCodeChange(code)
  }

  function handleCouponChange(value: string) {
    setCouponCode(value)
    setCouponError(null)

    // Check the code as it is entered: a matching coupon is applied straight
    // away, and a partial or unknown code clears any previously applied one.
    onAppliedCouponCodeChange(
      findDiscountCoupon(availableCoupons, value)?.code ?? null,
    )
  }

  function handleCouponBlur() {
    const coupon = findDiscountCoupon(availableCoupons, couponCode)

    if (coupon) {
      applyCouponCode(coupon.code)
      setCouponError(null)
      return
    }

    if (couponCode.trim() !== '') {
      onAppliedCouponCodeChange(null)
      setCouponError('That discount coupon code is not valid.')
    }
  }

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
              const lineDiscountMinor =
                appliedCoupon && showLineDiscounts
                  ? getItemDiscountMinor(item, country, appliedCoupon)
                  : 0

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
                    {lineDiscountMinor > 0 && appliedCoupon && (
                      <p
                        data-testid={`cart-line-discount-${item.productId}`}
                        className="mt-0.5 text-xs font-medium text-green-700"
                      >
                        Discount ({appliedCoupon.code}):{' '}
                        {formatPriceMinor(-lineDiscountMinor, country)}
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

          {availableCoupons.length > 0 && !totalUnavailable && (
            <div className="mt-3 border-t border-gray-200 pt-3">
              <label
                htmlFor={couponInputId}
                className="block text-xs font-medium tracking-wide text-gray-500 uppercase"
              >
                Discount coupon
              </label>
              <input
                id={couponInputId}
                type="text"
                value={couponCode}
                onChange={(event) => handleCouponChange(event.target.value)}
                onBlur={handleCouponBlur}
                aria-invalid={couponError ? true : undefined}
                aria-describedby={
                  couponError
                    ? couponErrorId
                    : appliedCoupon
                      ? couponStatusId
                      : undefined
                }
                autoComplete="off"
                placeholder="Enter coupon code"
                className="mt-1 w-full rounded-sm border border-gray-200 bg-white px-2.5 py-1.5 text-sm text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900"
              />

              {couponError && (
                <p
                  id={couponErrorId}
                  role="alert"
                  className="mt-2 text-xs text-red-700"
                >
                  {couponError}
                </p>
              )}

              {appliedCoupon && !couponError && (
                <p
                  id={couponStatusId}
                  role="status"
                  className={`mt-2 text-xs ${
                    discountMinor > 0 ? 'text-green-700' : 'text-gray-500'
                  }`}
                >
                  {discountMinor > 0
                    ? `Discount coupon ${appliedCoupon.code} applied.`
                    : couponAppliesToPricedLine
                      ? `Discount coupon ${appliedCoupon.code} gives no discount on these items.`
                      : `Discount coupon ${appliedCoupon.code} does not apply to any items in your cart.`}
                </p>
              )}
            </div>
          )}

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
                {appliedCoupon && discountMinor > 0 && (
                  <div className="mt-1 flex items-center justify-between">
                    <span className="text-sm text-gray-600">
                      Discount ({appliedCoupon.code},{' '}
                      {appliedCoupon.discountPercentage}%)
                    </span>
                    <span
                      data-testid="cart-discount"
                      className="text-right text-sm font-medium text-green-700"
                    >
                      {formatPriceMinor(-discountMinor, country)}
                    </span>
                  </div>
                )}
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
                        : formatPriceMinor(discountedNetMinor, country)}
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
              Items not available in {countryName} are excluded from the order.
            </p>
          )}

          {placeOrderError && (
            <p role="alert" className="mt-3 text-xs text-red-700">
              {placeOrderError}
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
                  disabled={isVatPending || isPlacingOrder || isNoOpCoupon}
                  className="rounded-sm bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isPlacingOrder ? 'Placing order…' : 'Place order'}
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
