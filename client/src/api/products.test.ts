import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchProducts, ProductsApiError, type Product } from './products'

const payload: Product[] = [
  {
    id: '1',
    name: 'Emperor Chair',
    shortDescription: 'A chair.',
    inStock: 1,
    allowSellingWhenOutOfStock: false,
    category: 'furniture',
    prices: { gbpMinor: 12500, eurMinor: null },
  },
]

function stubFetch(response: Partial<Response>) {
  const fetchMock = vi.fn().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetchMock)

  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchProducts', () => {
  it('requests the products endpoint and returns the payload', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      json: async () => payload,
    })

    await expect(fetchProducts()).resolves.toEqual(payload)
    expect(fetchMock).toHaveBeenCalledWith('/api/products', expect.anything())
    expect(fetchMock.mock.calls[0][1]?.signal).toBeUndefined()
  })

  it('asks for unavailable products when requested', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      json: async () => [],
    })

    await fetchProducts({ availableOnly: false })

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/products?availableOnly=false',
      expect.anything(),
    )
  })

  it('forwards the abort signal to fetch', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      json: async () => [],
    })
    const controller = new AbortController()

    await fetchProducts({ signal: controller.signal })

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/products',
      expect.objectContaining({ signal: controller.signal }),
    )
  })

  it('throws a typed error carrying the status for failed responses', async () => {
    stubFetch({ ok: false, status: 503 })

    const error = await fetchProducts().catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(ProductsApiError)
    expect(error).toMatchObject({
      name: 'ProductsApiError',
      status: 503,
      message: 'Failed to load products (503)',
    })
  })
})
