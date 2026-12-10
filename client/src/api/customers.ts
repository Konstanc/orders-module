import type {
  Customer,
  DiscountCoupon,
} from '../../../server/src/customers/customer.contract'

// The contract lives next to the server so both sides cannot drift apart.
export type { Customer, DiscountCoupon }

const API_BASE_URL = import.meta.env.VITE_API_URL ?? '/api'

/** Error carries the HTTP status so the dialog can explain a failed sign-in. */
export class CustomerLoginError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`Failed to sign in (${status})`)
    this.name = 'CustomerLoginError'
    this.status = status
  }
}

export type LoginCustomerOptions = {
  signal?: AbortSignal
}

export async function loginCustomer(
  email: string,
  { signal }: LoginCustomerOptions = {},
): Promise<Customer> {
  const response = await fetch(`${API_BASE_URL}/customers/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
    signal,
  })

  if (!response.ok) {
    throw new CustomerLoginError(response.status)
  }

  return (await response.json()) as Customer
}
