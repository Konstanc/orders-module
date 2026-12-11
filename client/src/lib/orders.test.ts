import { describe, expect, it } from 'vitest'
import type { CartItem } from './cart'
import {
  buildCreateOrderItems,
  formatOrderAmount,
  formatOrderDate,
  getOrderStatusLabel,
  getPaymentStatusLabel,
  getRemainingTime,
  getShortOrderReference,
} from './orders'

function item(overrides: Partial<CartItem> = {}): CartItem {
  return {
    productId: '1',
    name: 'Aurora Smart Speaker',
    category: 'electronics',
    prices: { gbpMinor: 7999, eurMinor: 8999 },
    quantity: 1,
    maxQuantity: 10,
    ...overrides,
  }
}

describe('buildCreateOrderItems', () => {
  it('maps cart lines to product ids and quantities', () => {
    expect(
      buildCreateOrderItems([item({ quantity: 3 })], 'GB'),
    ).toEqual([{ productId: '1', quantity: 3 }])
  })

  it('drops lines that cannot be priced in the selected country', () => {
    const items = [
      item(),
      item({
        productId: '2',
        name: 'Sterling Only Lamp',
        prices: { gbpMinor: 5000, eurMinor: null },
      }),
    ]

    expect(buildCreateOrderItems(items, 'IE')).toEqual([
      { productId: '1', quantity: 1 },
    ])
  })

  it('returns nothing when no line can be priced in the country', () => {
    expect(
      buildCreateOrderItems(
        [item({ prices: { gbpMinor: 5000, eurMinor: null } })],
        'IE',
      ),
    ).toEqual([])
  })

  it('returns nothing for an empty cart', () => {
    expect(buildCreateOrderItems([], 'GB')).toEqual([])
  })
})

describe('order presentation helpers', () => {
  it('formats amounts with the order snapshot country and currency', () => {
    expect(
      formatOrderAmount({ deliveryCountry: 'GB', currency: 'GBP' }, 12_345),
    ).toBe('£123.45')
    expect(
      formatOrderAmount({ deliveryCountry: 'IE', currency: 'EUR' }, 12_345),
    ).toBe('€123.45')
  })

  it('labels every order and payment status', () => {
    expect(getOrderStatusLabel('awaiting_payment')).toBe('Awaiting payment')
    expect(getOrderStatusLabel('confirmed')).toBe('Confirmed')
    expect(getOrderStatusLabel('expired')).toBe('Expired')
    expect(getOrderStatusLabel('refunded')).toBe('Refunded')

    expect(getPaymentStatusLabel('pending')).toBe('Pending')
    expect(getPaymentStatusLabel('failed')).toBe('Failed')
    expect(getPaymentStatusLabel('paid')).toBe('Paid')
    expect(getPaymentStatusLabel('expired')).toBe('Expired')
    expect(getPaymentStatusLabel('refunded')).toBe('Refunded')
  })

  it('shortens an order UUID to a readable reference', () => {
    expect(
      getShortOrderReference('9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e01'),
    ).toBe('#9F1D7C1E')
  })

  it('formats dates with the delivery country locale', () => {
    expect(
      formatOrderDate(
        { deliveryCountry: 'GB' },
        '2026-12-11T10:00:00.000Z',
      ),
    ).toContain('2026')
  })

  it('reports the time left before the payment deadline', () => {
    expect(
      getRemainingTime(
        '2026-12-11T10:10:00.000Z',
        new Date('2026-12-11T10:00:30.000Z'),
      ),
    ).toEqual({ label: '9m 30s', expired: false })
  })

  it('rounds a sub-second remainder up instead of showing zero', () => {
    expect(
      getRemainingTime(
        '2026-12-11T10:00:00.001Z',
        new Date('2026-12-11T10:00:00.000Z'),
      ),
    ).toEqual({ label: '0m 01s', expired: false })
  })

  it('marks a past deadline as expired', () => {
    expect(
      getRemainingTime(
        '2026-12-11T10:00:00.000Z',
        new Date('2026-12-11T10:00:01.000Z'),
      ),
    ).toEqual({ label: 'Expired', expired: true })
  })
})
