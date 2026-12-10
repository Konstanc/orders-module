import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchVatRates, VatApiError } from './vat'

function stubFetch(response: Partial<Response>) {
  const fetchMock = vi.fn().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetchMock)

  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchVatRates', () => {
  it('requests the VAT endpoint and returns the payload', async () => {
    const payload = [
      { country: 'GB', ratePercent: 20 },
      { country: 'IE', ratePercent: 23 },
    ]
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      json: async () => payload,
    })

    await expect(fetchVatRates()).resolves.toEqual(payload)
    expect(fetchMock).toHaveBeenCalledWith('/api/vat', expect.anything())
    expect(fetchMock.mock.calls[0][1]?.signal).toBeUndefined()
  })

  it('forwards the abort signal to fetch', async () => {
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      json: async () => [],
    })
    const controller = new AbortController()

    await fetchVatRates({ signal: controller.signal })

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/vat',
      expect.objectContaining({ signal: controller.signal }),
    )
  })

  it('throws a typed error carrying the status for failed responses', async () => {
    stubFetch({ ok: false, status: 502 })

    const error = await fetchVatRates().catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(VatApiError)
    expect(error).toMatchObject({
      name: 'VatApiError',
      status: 502,
      message: 'Failed to load VAT rates (502)',
    })
  })
})
