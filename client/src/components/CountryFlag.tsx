import { useId, type ComponentType } from 'react'
import { getCountryName, type CountryCode } from '../lib/countries'

type CountryFlagProps = {
  country: CountryCode
  className?: string
}

function UnitedKingdomFlag({ className }: { className?: string }) {
  const clipId = `union-jack-${useId().replace(/:/g, '')}`

  return (
    <svg
      viewBox="0 0 60 30"
      className={className}
      role="img"
      aria-label={`Flag of ${getCountryName('GB')}`}
    >
      <clipPath id={clipId}>
        <path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" />
      </clipPath>
      <rect width="60" height="30" fill="#012169" />
      <path
        d="M0,0 L60,30 M60,0 L0,30"
        stroke="#ffffff"
        strokeWidth="6"
      />
      <path
        d="M0,0 L60,30 M60,0 L0,30"
        stroke="#c8102e"
        strokeWidth="4"
        clipPath={`url(#${clipId})`}
      />
      <path d="M30,0 v30 M0,15 h60" stroke="#ffffff" strokeWidth="10" />
      <path d="M30,0 v30 M0,15 h60" stroke="#c8102e" strokeWidth="6" />
    </svg>
  )
}

function IrelandFlag({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 3 2"
      className={className}
      role="img"
      aria-label={`Flag of ${getCountryName('IE')}`}
    >
      <rect width="1" height="2" fill="#169b62" />
      <rect x="1" width="1" height="2" fill="#ffffff" />
      <rect x="2" width="1" height="2" fill="#ff883e" />
    </svg>
  )
}

/**
 * Exhaustive mapping: adding a country to `countries` without a flag here is a
 * type error instead of silently falling back to another country's flag.
 */
const flagsByCountry: Record<
  CountryCode,
  ComponentType<{ className?: string }>
> = {
  GB: UnitedKingdomFlag,
  IE: IrelandFlag,
}

function CountryFlag({ country, className }: CountryFlagProps) {
  const Flag = flagsByCountry[country]

  return <Flag className={className} />
}

export default CountryFlag
