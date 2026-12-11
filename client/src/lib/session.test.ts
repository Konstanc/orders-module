import { describe, expect, it } from 'vitest'
import {
  CUSTOMER_EMAIL_STORAGE_KEY,
  clearStoredCustomerEmail,
  loadStoredCustomerEmail,
  storeCustomerEmail,
} from './session'

describe('stored customer email', () => {
  it('stores and restores the email used for the demo identity', () => {
    storeCustomerEmail('frank.herbert@dune.com')

    expect(localStorage.getItem(CUSTOMER_EMAIL_STORAGE_KEY)).toBe(
      'frank.herbert@dune.com',
    )
    expect(loadStoredCustomerEmail()).toBe('frank.herbert@dune.com')
  })

  it('ignores an empty stored email', () => {
    localStorage.setItem(CUSTOMER_EMAIL_STORAGE_KEY, '   ')

    expect(loadStoredCustomerEmail()).toBeNull()
  })

  it('clears the stored email on sign-out', () => {
    storeCustomerEmail('frank.herbert@dune.com')
    clearStoredCustomerEmail()

    expect(loadStoredCustomerEmail()).toBeNull()
  })
})
