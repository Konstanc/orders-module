import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Order } from '../api/orders'
import RefundDialog from './RefundDialog'

const order = {
  id: '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e01',
  deliveryCountry: 'GB',
  currency: 'GBP',
  totalMinor: 12_345,
} as Order

describe('RefundDialog', () => {
  it('shows the exact amount in the order currency', () => {
    render(
      <RefundDialog order={order} onClose={() => {}} onConfirm={() => {}} />,
    )

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByTestId('refund-amount')).toHaveTextContent('£123.45')
  })

  it('confirms and cancels the refund', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    const onClose = vi.fn()

    render(
      <RefundDialog
        order={order}
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'Request refund' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('disables the actions while the refund is submitting', () => {
    render(
      <RefundDialog
        order={order}
        onClose={() => {}}
        onConfirm={() => {}}
        isSubmitting
      />,
    )

    expect(
      screen.getByRole('button', { name: 'Requesting refund…' }),
    ).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
  })

  it('shows a refund error inline', () => {
    render(
      <RefundDialog
        order={order}
        onClose={() => {}}
        onConfirm={() => {}}
        error="Order is not refundable"
      />,
    )

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Order is not refundable',
    )
  })
})
