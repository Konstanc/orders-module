import { useId } from 'react'
import type { Order } from '../api/orders'
import { formatOrderAmount, getShortOrderReference } from '../lib/orders'
import ModalDialog from './ModalDialog'

type RefundDialogProps = {
  order: Pick<
    Order,
    'id' | 'deliveryCountry' | 'currency' | 'totalMinor'
  >
  onClose: () => void
  onConfirm: () => void
  isSubmitting?: boolean
  error?: string | null
}

function RefundDialog({
  order,
  onClose,
  onConfirm,
  isSubmitting = false,
  error = null,
}: RefundDialogProps) {
  const titleId = useId()

  return (
    <ModalDialog
      labelledBy={titleId}
      onClose={onClose}
      closeDisabled={isSubmitting}
    >
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2
            id={titleId}
            className="text-base font-semibold tracking-tight text-gray-900"
          >
            Request a full refund?
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            Order {getShortOrderReference(order.id)} will be refunded in full.
            This cannot be undone.
          </p>
        </div>
        <button
          type="button"
          aria-label="Close refund dialog"
          onClick={onClose}
          disabled={isSubmitting}
          className="-mr-1 -mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-lg leading-none text-gray-500 hover:bg-gray-100 hover:text-gray-900 disabled:opacity-50"
        >
          ×
        </button>
      </div>

      <div className="rounded border border-gray-200 bg-gray-50 px-3 py-2">
        <div className="flex items-center justify-between gap-4">
          <span className="text-sm text-gray-600">Refund amount</span>
          <span
            data-testid="refund-amount"
            className="text-base font-semibold tabular-nums text-gray-900"
          >
            {formatOrderAmount(order, order.totalMinor)}
          </span>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting}
          className="rounded-sm border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={isSubmitting}
          className="rounded-sm bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSubmitting ? 'Requesting refund…' : 'Request refund'}
        </button>
      </div>
    </ModalDialog>
  )
}

export default RefundDialog
