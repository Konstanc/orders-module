import type { CountryCode } from '../common/country.contract.js';

/**
 * Canonical shape of the VAT rates returned by the VAT API.
 *
 * This file must stay free of runtime dependencies: the client imports it
 * type-only (`import type`) so both sides share one contract without pulling
 * server code into the browser bundle.
 */
export type VatRate = {
  country: CountryCode;
  /** VAT rate as a percentage, e.g. `20` means 20%. */
  ratePercent: number;
};
