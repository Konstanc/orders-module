/**
 * Countries the storefront supports. Shared by the customer and VAT contracts
 * so neither domain depends on the other just to name a country.
 *
 * This file must stay free of runtime dependencies: the client imports it
 * type-only (`import type`) so both sides share one contract without pulling
 * server code into the browser bundle.
 */
export type CountryCode = 'GB' | 'IE';
