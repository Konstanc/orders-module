import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import OrderStatusBadge from './OrderStatusBadge'

describe('OrderStatusBadge', () => {
  it('labels order statuses', () => {
    render(<OrderStatusBadge status="awaiting_payment" />)

    expect(screen.getByText('Awaiting payment')).toBeInTheDocument()
  })

  it('labels payment statuses when asked', () => {
    render(<OrderStatusBadge status="failed" kind="payment" />)

    expect(screen.getByText('Failed')).toBeInTheDocument()
  })

  it('recognises payment-only statuses without an explicit kind', () => {
    render(<OrderStatusBadge status="pending" />)

    expect(screen.getByText('Pending')).toBeInTheDocument()
  })

  it('distinguishes an expired order from an expired payment', () => {
    render(<OrderStatusBadge status="expired" />)

    expect(screen.getByText('Expired')).toBeInTheDocument()
  })
})
