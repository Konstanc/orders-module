/**
 * The demo identity is the customer's email address. Persisting it lets the
 * orders pages survive a page reload without pretending this is a real
 * authenticated session; the API still looks the customer up on every request.
 */
export const CUSTOMER_EMAIL_STORAGE_KEY = 'orders-module.customer-email'

export function loadStoredCustomerEmail(): string | null {
  try {
    const stored = localStorage.getItem(CUSTOMER_EMAIL_STORAGE_KEY)
    const email = stored?.trim() ?? ''

    return email === '' ? null : email
  } catch {
    // Storage may be unavailable (e.g. blocked cookies); signing in still works.
    return null
  }
}

export function storeCustomerEmail(email: string): void {
  try {
    localStorage.setItem(CUSTOMER_EMAIL_STORAGE_KEY, email)
  } catch {
    // Remembering the identity is a convenience, not a requirement.
  }
}

export function clearStoredCustomerEmail(): void {
  try {
    localStorage.removeItem(CUSTOMER_EMAIL_STORAGE_KEY)
  } catch {
    // Nothing to recover from: the in-memory customer is still signed out.
  }
}
