import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import Header from './Header'
import { DEFAULT_COUNTRY, type CountryCode } from '../lib/countries'

function HeaderHarness() {
  const [country, setCountry] = useState<CountryCode>(DEFAULT_COUNTRY)

  return <Header country={country} onCountryChange={setCountry} />
}

describe('Header', () => {
  it('shows only the flag of the selected country', () => {
    render(<HeaderHarness />)

    const selector = screen.getByRole('button', {
      name: 'Country: United Kingdom',
    })

    expect(selector.textContent).toBe('')
    expect(
      screen.getByRole('img', { name: 'Flag of United Kingdom' }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/GB/)).not.toBeInTheDocument()
    expect(screen.queryByText(/United Kingdom/)).not.toBeInTheDocument()
  })

  it('shows country names only while the menu is open', async () => {
    const user = userEvent.setup()
    render(<HeaderHarness />)

    await user.click(
      screen.getByRole('button', { name: 'Country: United Kingdom' }),
    )

    expect(screen.getByRole('option', { name: 'Ireland' })).toBeInTheDocument()
  })

  it('switches the flag when another country is selected', async () => {
    const user = userEvent.setup()
    render(<HeaderHarness />)

    await user.click(
      screen.getByRole('button', { name: 'Country: United Kingdom' }),
    )
    await user.click(screen.getByRole('option', { name: 'Ireland' }))

    expect(
      screen.getByRole('button', { name: 'Country: Ireland' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('img', { name: 'Flag of Ireland' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('img', { name: 'Flag of United Kingdom' }),
    ).not.toBeInTheDocument()
  })

  it('opens the menu with the keyboard and closes it with Escape', async () => {
    const user = userEvent.setup()
    render(<HeaderHarness />)

    const selector = screen.getByRole('button', {
      name: 'Country: United Kingdom',
    })
    selector.focus()
    await user.keyboard('{ArrowDown}')

    expect(
      await screen.findByRole('option', { name: 'Ireland' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('option', { name: 'United Kingdom' }),
    ).toHaveFocus()

    await user.keyboard('{Escape}')

    expect(
      screen.queryByRole('option', { name: 'Ireland' }),
    ).not.toBeInTheDocument()
    expect(selector).toHaveFocus()
  })

  it('returns focus to the trigger when tabbing out of the options', async () => {
    const user = userEvent.setup()
    render(<HeaderHarness />)

    const selector = screen.getByRole('button', {
      name: 'Country: United Kingdom',
    })
    await user.click(selector)

    expect(
      screen.getByRole('option', { name: 'United Kingdom' }),
    ).toHaveFocus()

    await user.tab({ shift: true })
    expect(selector).toHaveFocus()

    await user.keyboard('{Escape}')

    expect(
      screen.queryByRole('option', { name: 'Ireland' }),
    ).not.toBeInTheDocument()
    expect(selector).toHaveFocus()
  })

  it('closes the menu when clicking outside the selector', async () => {
    const user = userEvent.setup()
    render(
      <>
        <button type="button">Outside</button>
        <HeaderHarness />
      </>,
    )

    await user.click(
      screen.getByRole('button', { name: 'Country: United Kingdom' }),
    )
    expect(screen.getByRole('option', { name: 'Ireland' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Outside' }))

    expect(
      screen.queryByRole('option', { name: 'Ireland' }),
    ).not.toBeInTheDocument()
  })

  it('closes the menu when keyboard focus leaves the selector', async () => {
    const user = userEvent.setup()
    render(
      <>
        <button type="button">Before selector</button>
        <HeaderHarness />
      </>,
    )

    const selector = screen.getByRole('button', {
      name: 'Country: United Kingdom',
    })
    await user.click(selector)
    await user.tab({ shift: true })
    await user.tab({ shift: true })

    expect(
      screen.getByRole('button', { name: 'Before selector' }),
    ).toHaveFocus()
    expect(
      screen.queryByRole('option', { name: 'Ireland' }),
    ).not.toBeInTheDocument()
  })
})
