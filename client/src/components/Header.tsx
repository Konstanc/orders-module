import CountrySelector from './CountrySelector'
import type { CountryCode } from '../lib/countries'

type HeaderProps = {
  country: CountryCode
  onCountryChange: (country: CountryCode) => void
}

function Header({ country, onCountryChange }: HeaderProps) {
  return (
    <header className="border-b border-gray-200 bg-white">
      <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-4 sm:px-6">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-gray-900 text-sm font-semibold tracking-wide text-white">
          FS
        </div>
        <span className="min-w-0 truncate text-base font-semibold tracking-tight text-gray-900">
          Furniture and Electronics Store
        </span>
        <div className="ml-auto">
          <CountrySelector
            country={country}
            onCountryChange={onCountryChange}
          />
        </div>
      </div>
    </header>
  )
}

export default Header
