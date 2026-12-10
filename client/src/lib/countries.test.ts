import { describe, expect, it } from 'vitest'
import {
  DEFAULT_COUNTRY,
  isCountryCode,
  loadStoredCountry,
  storeCountry,
} from './countries'

describe('isCountryCode', () => {
  it('accepts supported codes only', () => {
    expect(isCountryCode('GB')).toBe(true)
    expect(isCountryCode('IE')).toBe(true)
    expect(isCountryCode('US')).toBe(false)
    expect(isCountryCode(null)).toBe(false)
  })
})

describe('country storage', () => {
  it('falls back to the default country when nothing is stored', () => {
    expect(loadStoredCountry()).toBe(DEFAULT_COUNTRY)
  })

  it('restores a previously stored country', () => {
    storeCountry('IE')

    expect(loadStoredCountry()).toBe('IE')
  })

  it('ignores an unsupported stored value', () => {
    localStorage.setItem('orders-module.country', 'US')

    expect(loadStoredCountry()).toBe(DEFAULT_COUNTRY)
  })
})
