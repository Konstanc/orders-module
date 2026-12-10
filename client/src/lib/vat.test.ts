import { describe, expect, it } from 'vitest'
import { calculateVat, getVatRatePercent } from './vat'

const rates = [
  { country: 'GB' as const, ratePercent: 20 },
  { country: 'IE' as const, ratePercent: 23 },
]

describe('getVatRatePercent', () => {
  it('returns the rate for the selected country', () => {
    expect(getVatRatePercent(rates, 'GB')).toBe(20)
    expect(getVatRatePercent(rates, 'IE')).toBe(23)
  })

  it('returns null before the rates load or for a missing country', () => {
    expect(getVatRatePercent(undefined, 'GB')).toBeNull()
    expect(getVatRatePercent([], 'IE')).toBeNull()
  })

  it('treats a malformed rate as unavailable', () => {
    const malformed = [
      { country: 'GB' as const, ratePercent: Number.NaN },
      { country: 'IE' as const, ratePercent: -1 },
    ]

    expect(getVatRatePercent(malformed, 'GB')).toBeNull()
    expect(getVatRatePercent(malformed, 'IE')).toBeNull()
  })
})

describe('calculateVat', () => {
  it('adds the UK 20% VAT to a net price', () => {
    expect(calculateVat(7999, 20)).toEqual({
      netMinor: 7999,
      vatMinor: 1600,
      grossMinor: 9599,
    })
  })

  it('adds the Irish 23% VAT to a net price', () => {
    expect(calculateVat(8999, 23)).toEqual({
      netMinor: 8999,
      vatMinor: 2070,
      grossMinor: 11069,
    })
  })

  it('rounds the VAT amount to the nearest minor unit', () => {
    expect(calculateVat(5, 20)).toEqual({
      netMinor: 5,
      vatMinor: 1,
      grossMinor: 6,
    })
  })

  it('leaves the price unchanged at a zero rate', () => {
    expect(calculateVat(12500, 0)).toEqual({
      netMinor: 12500,
      vatMinor: 0,
      grossMinor: 12500,
    })
  })
})
