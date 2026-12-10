import type { VatRate } from '../api/vat'
import type { CountryCode } from './countries'

/**
 * VAT rate for a country, or `null` when the API has not supplied one (still
 * loading, failed, or the country is not supported).
 */
export function getVatRatePercent(
  rates: readonly VatRate[] | undefined,
  country: CountryCode,
): number | null {
  const ratePercent = rates?.find(
    (rate) => rate.country === country,
  )?.ratePercent

  return typeof ratePercent === 'number' &&
    Number.isFinite(ratePercent) &&
    ratePercent >= 0
    ? ratePercent
    : null
}

export type VatAmounts = {
  /** Price excluding VAT, in minor currency units. */
  netMinor: number
  /** VAT amount, in minor currency units, rounded to the nearest unit. */
  vatMinor: number
  /** Price including VAT, in minor currency units. */
  grossMinor: number
}

/**
 * Splits a net price into its VAT amount and gross price. VAT is rounded to
 * the nearest minor unit, which is how tax is presented on a receipt.
 */
export function calculateVat(
  netMinor: number,
  ratePercent: number,
): VatAmounts {
  const vatMinor = Math.round((netMinor * ratePercent) / 100)

  return { netMinor, vatMinor, grossMinor: netMinor + vatMinor }
}
