import { useEffect, useId, useRef, useState } from 'react'
import { countries, type CountryCode } from '../lib/countries'
import CountryFlag from './CountryFlag'

type CountrySelectorProps = {
  country: CountryCode
  onCountryChange: (country: CountryCode) => void
}

function CountrySelector({ country, onCountryChange }: CountrySelectorProps) {
  const [isOpen, setIsOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])
  const listboxId = useId()
  const selectedIndex = countries.findIndex((option) => option.code === country)
  const selectedName = countries[selectedIndex]?.name ?? ''

  // Focus the current country as soon as the menu opens.
  useEffect(() => {
    if (isOpen) {
      optionRefs.current[selectedIndex]?.focus()
    }
  }, [isOpen, selectedIndex])

  // Clicking anywhere outside the selector dismisses the menu.
  useEffect(() => {
    if (!isOpen) {
      return
    }

    function handlePointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [isOpen])

  function closeMenu() {
    setIsOpen(false)
    buttonRef.current?.focus()
  }

  function selectCountry(nextCountry: CountryCode) {
    onCountryChange(nextCountry)
    closeMenu()
  }

  function moveFocus(index: number, step: number) {
    const nextIndex = (index + step + countries.length) % countries.length
    optionRefs.current[nextIndex]?.focus()
  }

  return (
    <div
      ref={containerRef}
      className="relative"
      // Close when keyboard focus leaves the widget (e.g. Shift+Tab out).
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setIsOpen(false)
        }
      }}
    >
      {/*
        A plain button that opens a listbox. The selected country is announced
        through the button's label; keyboard focus moves into the options while
        the menu is open, so the trigger must not claim the combobox role.
      */}
      <button
        ref={buttonRef}
        type="button"
        aria-label={`Country: ${selectedName}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        onClick={() => setIsOpen((open) => !open)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            if (isOpen) {
              event.preventDefault()
              closeMenu()
            }

            return
          }

          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()

            if (isOpen) {
              optionRefs.current[selectedIndex]?.focus()
            } else {
              setIsOpen(true)
            }
          }
        }}
        className="flex h-8 cursor-pointer items-center gap-2 rounded-sm border border-gray-200 bg-white px-2.5 text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900"
      >
        <CountryFlag
          country={country}
          className="h-3.5 w-5 rounded-[2px] ring-1 ring-black/10"
        />
        <svg
          viewBox="0 0 20 20"
          aria-hidden="true"
          className="h-4 w-4 fill-none stroke-gray-500 stroke-2"
        >
          <path
            d="m6 8 4 4 4-4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {isOpen && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label="Country"
          className="absolute right-0 z-20 mt-1 min-w-48 rounded border border-gray-200 bg-white py-1 shadow-lg"
        >
          {countries.map((option, index) => {
            const isSelected = option.code === country

            return (
              <li key={option.code} role="none">
                <button
                  ref={(element) => {
                    optionRefs.current[index] = element
                  }}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => selectCountry(option.code)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.preventDefault()
                      closeMenu()
                    } else if (event.key === 'ArrowDown') {
                      event.preventDefault()
                      moveFocus(index, 1)
                    } else if (event.key === 'ArrowUp') {
                      event.preventDefault()
                      moveFocus(index, -1)
                    } else if (event.key === 'Home') {
                      event.preventDefault()
                      optionRefs.current[0]?.focus()
                    } else if (event.key === 'End') {
                      event.preventDefault()
                      optionRefs.current[countries.length - 1]?.focus()
                    } else if (event.key === 'Tab') {
                      // Close and hand focus back to the trigger, so it can
                      // never be lost when the focused option unmounts.
                      event.preventDefault()
                      closeMenu()
                    }
                  }}
                  className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs font-medium ${
                    isSelected
                      ? 'bg-gray-100 text-gray-900'
                      : 'text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <span aria-hidden="true">
                    <CountryFlag
                      country={option.code}
                      className="h-3.5 w-5 rounded-[2px] ring-1 ring-black/10"
                    />
                  </span>
                  <span>{option.name}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export default CountrySelector
