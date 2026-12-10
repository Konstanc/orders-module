import type { VatRate } from '../../../server/src/vat/vat.contract'

// The contract lives next to the server so both sides cannot drift apart.
export type { VatRate }

const API_BASE_URL = import.meta.env.VITE_API_URL ?? '/api'

/** Error carries the HTTP status so callers can tell retryable failures apart. */
export class VatApiError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`Failed to load VAT rates (${status})`)
    this.name = 'VatApiError'
    this.status = status
  }
}

export type FetchVatRatesOptions = {
  signal?: AbortSignal
}

export async function fetchVatRates({
  signal,
}: FetchVatRatesOptions = {}): Promise<VatRate[]> {
  const response = await fetch(`${API_BASE_URL}/vat`, { signal })

  if (!response.ok) {
    throw new VatApiError(response.status)
  }

  return (await response.json()) as VatRate[]
}
