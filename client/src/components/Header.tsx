import { Link } from 'react-router-dom'
import type { Customer } from '../api/customers'
import CountrySelector from './CountrySelector'
import type { CountryCode } from '../lib/countries'

type HeaderProps = {
  country: CountryCode
  customer: Customer | null
  cartItemCount: number
  onCountryChange: (country: CountryCode) => void
  onOpenCart: () => void
  onSignIn: () => void
  onSignOut: () => void
}

function Header({
  country,
  customer,
  cartItemCount,
  onCountryChange,
  onOpenCart,
  onSignIn,
  onSignOut,
}: HeaderProps) {
  return (
    <header className="border-b border-gray-200 bg-white">
      <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-4 sm:px-6">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-gray-900 text-sm font-semibold tracking-wide text-white">
          FS
        </div>
        <span className="min-w-0 truncate text-base font-semibold tracking-tight text-gray-900">
          Furniture and Electronics Store
        </span>
        <div className="ml-auto flex min-w-0 items-center gap-3">
          <CountrySelector
            country={country}
            onCountryChange={onCountryChange}
          />

          <button
            type="button"
            aria-label={`Shopping cart, ${cartItemCount} ${
              cartItemCount === 1 ? 'item' : 'items'
            }`}
            onClick={onOpenCart}
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-sm border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900"
          >
            <svg
              viewBox="0 0 20 20"
              aria-hidden="true"
              className="h-4 w-4 fill-none stroke-gray-600 stroke-2"
            >
              <path
                d="M3 4h1.5l1.6 8.2a1 1 0 0 0 1 .8h6.9a1 1 0 0 0 1-.8L16.5 6H5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="8" cy="16" r="1" className="fill-gray-600 stroke-none" />
              <circle cx="14" cy="16" r="1" className="fill-gray-600 stroke-none" />
            </svg>
            <span className="hidden sm:inline">Cart</span>
            {cartItemCount > 0 && (
              <span
                aria-hidden="true"
                className="flex h-4 min-w-4 items-center justify-center rounded-full bg-gray-900 px-1 text-[10px] font-semibold leading-none text-white"
              >
                {cartItemCount}
              </span>
            )}
          </button>

          {customer ? (
            <div className="flex min-w-0 items-center gap-2 border-l border-gray-200 pl-3">
              <Link
                to="/orders"
                className="shrink-0 rounded-sm px-1.5 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900"
              >
                Orders
              </Link>
              <div className="min-w-0 max-w-40 text-right sm:max-w-56">
                <p className="truncate text-sm font-medium text-gray-900">
                  {customer.name}
                </p>
                <p className="truncate text-xs text-gray-500">
                  {customer.email}
                </p>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="shrink-0 rounded-sm px-1.5 py-1 text-xs font-medium text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900"
              >
                Sign out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="shrink-0 rounded-sm bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 focus-visible:ring-offset-2"
            >
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  )
}

export default Header
