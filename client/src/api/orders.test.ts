import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createOrder,
  fetchOrder,
  fetchOrders,
  fetchOrderStatus,
  OrdersApiError,
  requestRefund,
  simulatePayment,
  type CreateOrderRequest,
  type Order,
} from './orders'

const order = {
  id: '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e01',
  status: 'awaiting_payment',
  paymentStatus: 'pending',
} as Order

const request: CreateOrderRequest = {
  country: 'GB',
  items: [
    { productId: '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e01', quantity: 2 },
  ],
  couponCode: 'ALL25',
}

function stubFetch(response: Partial<Response>) {
  const fetchMock = vi.fn().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetchMock)

  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('orders API', () => {
  it('creates an order with the identity header and no email in the body', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 201,
      json: async () => order,
    })

    await expect(
      createOrder('frank.herbert@dune.com', request),
    ).resolves.toEqual(order)

    expect(fetchMock).toHaveBeenCalledWith('/api/orders', {
      method: 'POST',
      body: JSON.stringify(request),
      signal: undefined,
      headers: {
        'X-Customer-Email': 'frank.herbert@dune.com',
        'Content-Type': 'application/json',
      },
    })
    expect(fetchMock.mock.calls[0][1]?.body).not.toContain('customerEmail')
  })

  it('sends the identity header on every read and action route', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      json: async () => order,
    })

    await fetchOrders('frank.herbert@dune.com')
    await fetchOrder('frank.herbert@dune.com', order.id)
    await fetchOrderStatus('frank.herbert@dune.com', order.id)
    await simulatePayment('frank.herbert@dune.com', order.id, 'success')
    await requestRefund('frank.herbert@dune.com', order.id)

    const calls = fetchMock.mock.calls as [string, RequestInit][]

    expect(calls.map(([url]) => url)).toEqual([
      '/api/orders',
      `/api/orders/${order.id}`,
      `/api/orders/${order.id}/status`,
      `/api/orders/${order.id}/payments/simulate`,
      `/api/orders/${order.id}/refunds`,
    ])
    for (const [, init] of calls) {
      expect(init.headers).toMatchObject({
        'X-Customer-Email': 'frank.herbert@dune.com',
      })
    }
    expect(fetchMock.mock.calls[3][1]?.body).toBe(
      JSON.stringify({ outcome: 'success' }),
    )
  })

  it('forwards the abort signal to fetch', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      json: async () => order,
    })
    const controller = new AbortController()

    await createOrder('frank.herbert@dune.com', request, {
      signal: controller.signal,
    })

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/orders',
      expect.objectContaining({ signal: controller.signal }),
    )
  })

  it('throws a typed error carrying the server validation message', async () => {
    stubFetch({
      ok: false,
      status: 400,
      json: async () => ({
        message: ['items should not be empty', 'country must be GB or IE'],
      }),
    })

    const error = await createOrder('frank.herbert@dune.com', request).catch(
      (reason: unknown) => reason,
    )

    expect(error).toBeInstanceOf(OrdersApiError)
    expect(error).toMatchObject({
      name: 'OrdersApiError',
      status: 400,
      message: 'items should not be empty, country must be GB or IE',
    })
  })

  it('falls back to the status when the error body is not JSON', async () => {
    stubFetch({
      ok: false,
      status: 401,
      json: async () => {
        throw new Error('No JSON body')
      },
    })

    const error = await fetchOrders('nobody@example.com').catch(
      (reason: unknown) => reason,
    )

    expect(error).toMatchObject({
      name: 'OrdersApiError',
      status: 401,
      message: 'Order request failed (401)',
    })
  })
})
