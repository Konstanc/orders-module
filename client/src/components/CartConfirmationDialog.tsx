import { useId } from 'react'
import type { Product } from '../api/products'
import type { CountryCode } from '../lib/countries'
import {
  formatPriceMinor,
  getPriceMinorForCountry,
} from '../lib/products'
import { calculateVat } from '../lib/vat'
import ModalDialog from './ModalDialog'

type CartConfirmationDialogProps = {
  product: Product
  quantityInCart: number
  country: CountryCode
  vatPercent: number | null
  onClose: () => void
  onViewCart: () => void
}

function CartConfirmationDialog({
  product,
  quantityInCart,
  country,
  vatPercent,
  onClose,
  onViewCart,
}: CartConfirmationDialogProps) {
  const titleId = useId()
  const priceMinor = getPriceMinorForCountry(product, country)
  const vatAmounts =
    priceMinor !== null && vatPercent !== null
      ? calculateVat(priceMinor, vatPercent)
      : null

  return (
    <ModalDialog labelledBy={titleId} onClose={onClose}>
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2
            id={titleId}
            className="text-base font-semibold tracking-tight text-gray-900"
          >
            Added to cart
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            <span className="font-medium text-gray-900">{product.name}</span>{' '}
            was added to your shopping cart.
          </p>
        </div>
        <button
          type="button"
          aria-label="Close add to cart confirmation"
          onClick={onClose}
          className="-mr-1 -mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-lg leading-none text-gray-500 hover:bg-gray-100 hover:text-gray-900"
        >
          ×
        </button>
      </div>

      {/* Unit price breakdown, with VAT shown separately. */}
      <dl className="rounded border border-gray-200 bg-gray-50 px-3 py-2 text-sm">
        <div className="flex items-center justify-between gap-3">
          <dt className="text-gray-600">Price per item (ex VAT)</dt>
          <dd className="font-semibold text-gray-900">
            {formatPriceMinor(priceMinor, country)}
          </dd>
        </div>
        {vatAmounts !== null && vatPercent !== null && (
          <>
            <div className="mt-1 flex items-center justify-between gap-3">
              <dt className="text-gray-600">VAT per item ({vatPercent}%)</dt>
              <dd className="font-semibold text-gray-900">
                {formatPriceMinor(vatAmounts.vatMinor, country)}
              </dd>
            </div>
            <div className="mt-1 flex items-center justify-between gap-3">
              <dt className="text-gray-600">Price per item (inc VAT)</dt>
              <dd className="font-semibold text-gray-900">
                {formatPriceMinor(vatAmounts.grossMinor, country)}
              </dd>
            </div>
          </>
        )}
        <div className="mt-1 flex items-center justify-between gap-3">
          <dt className="text-gray-600">Quantity in cart</dt>
          <dd className="font-semibold text-gray-900">{quantityInCart}</dd>
        </div>
      </dl>

      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="rounded-sm border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50"
        >
          Continue shopping
        </button>
        <button
          type="button"
          onClick={onViewCart}
          className="rounded-sm bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-700"
        >
          View cart
        </button>
      </div>
    </ModalDialog>
  )
}

export default CartConfirmationDialog
