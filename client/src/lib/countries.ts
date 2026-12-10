export const countries = [
  {
    code: 'GB',
    name: 'United Kingdom',
    locale: 'en-GB',
    currency: 'GBP',
  },
  { code: 'IE', name: 'Ireland', locale: 'en-IE', currency: 'EUR' },
] as const

export type Country = (typeof countries)[number]
export type CountryCode = Country['code']
export type CountryCurrency = Country['currency']

export const DEFAULT_COUNTRY: CountryCode = 'GB'

const COUNTRY_STORAGE_KEY = 'orders-module.country'

export function isCountryCode(value: string | null): value is CountryCode {
  return countries.some((country) => country.code === value)
}

export function getCountry(code: CountryCode): Country {
  return countries.find((country) => country.code === code) ?? countries[0]
}

export function getCountryName(code: CountryCode): string {
  return getCountry(code).name
}

/** Restores the shopper's last country choice, falling back to the default. */
export function loadStoredCountry(): CountryCode {
  try {
    const stored = localStorage.getItem(COUNTRY_STORAGE_KEY)
    return isCountryCode(stored) ? stored : DEFAULT_COUNTRY
  } catch {
    // Storage may be unavailable (e.g. blocked cookies); the default still works.
    return DEFAULT_COUNTRY
  }
}

export function storeCountry(code: CountryCode): void {
  try {
    localStorage.setItem(COUNTRY_STORAGE_KEY, code)
  } catch {
    // Persisting the choice is a convenience, not a requirement.
  }
}
