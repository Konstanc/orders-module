import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CustomerLoginError,
  loginCustomer,
  type Customer,
} from './customers'

const customer: Customer = {
  id: 'customer-1',
  name: 'Frank Herbert',
  email: 'frank.herbert@dune.com',
  deliveryCountry: 'GB',
  orderCurrency: 'GBP',
  completedOrdersCount: 2,
  abandonedOrdersCount: 3,
  discountCoupons: [],
}

function stubFetch(response: Partial<Response>) {
  const fetchMock = vi.fn().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetchMock)

  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('loginCustomer', () => {
  it('posts the email and returns the customer', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      json: async () => customer,
    })

    await expect(loginCustomer(customer.email)).resolves.toEqual(customer)
    expect(fetchMock).toHaveBeenCalledWith('/api/customers/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: customer.email }),
      signal: undefined,
    })
  })

  it('forwards the abort signal to fetch', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      json: async () => customer,
    })
    const controller = new AbortController()

    await loginCustomer(customer.email, { signal: controller.signal })

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/customers/login',
      expect.objectContaining({ signal: controller.signal }),
    )
  })

  it('throws a typed error carrying the status for failed responses', async () => {
    stubFetch({ ok: false, status: 401 })

    const error = await loginCustomer('nobody@example.com').catch(
      (reason: unknown) => reason,
    )

    expect(error).toBeInstanceOf(CustomerLoginError)
    expect(error).toMatchObject({
      name: 'CustomerLoginError',
      status: 401,
      message: 'Failed to sign in (401)',
    })
  })
})
