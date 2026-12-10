import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CustomerLoginError,
  loginCustomer,
  type Customer,
} from '../api/customers'
import LoginDialog from './LoginDialog'

vi.mock('../api/customers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/customers')>()

  return {
    ...actual,
    loginCustomer: vi.fn(),
  }
})

const customer: Customer = {
  id: 'customer-1',
  name: 'Frank Herbert',
  email: 'frank.herbert@dune.com',
  deliveryCountry: 'GB',
  orderCurrency: 'GBP',
  completedOrdersCount: 2,
  abandonedOrdersCount: 3,
  discountCoupons: [],
}

function renderDialog() {
  const onClose = vi.fn()
  const onSignedIn = vi.fn()

  render(<LoginDialog onClose={onClose} onSignedIn={onSignedIn} />)

  return { onClose, onSignedIn }
}

beforeEach(() => {
  vi.mocked(loginCustomer).mockReset().mockResolvedValue(customer)
})

describe('LoginDialog', () => {
  it('explains why signing in is needed', () => {
    render(
      <LoginDialog
        message="Login to place the order"
        onClose={() => {}}
        onSignedIn={() => {}}
      />,
    )

    expect(
      screen.getByText('Login to place the order'),
    ).toBeInTheDocument()
  })

  it('falls back to the default explanation', () => {
    renderDialog()

    expect(
      screen.getByText('Enter your customer email to continue.'),
    ).toBeInTheDocument()
  })

  it('focuses the email field when it opens', () => {
    renderDialog()

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveFocus()
  })

  it('keeps Tab focus inside the dialog', async () => {
    const user = userEvent.setup()
    renderDialog()
    const emailInput = screen.getByLabelText('Email')
    const closeButton = screen.getByRole('button', {
      name: 'Close sign in dialog',
    })
    const cancelButton = screen.getByRole('button', { name: 'Cancel' })
    const signInButton = screen.getByRole('button', { name: 'Sign in' })

    expect(emailInput).toHaveFocus()

    await user.tab()
    expect(cancelButton).toHaveFocus()

    await user.tab()
    expect(signInButton).toHaveFocus()

    await user.tab()
    expect(closeButton).toHaveFocus()

    await user.tab({ shift: true })
    expect(signInButton).toHaveFocus()
  })

  it('locks page scroll while it is open', () => {
    const { unmount } = render(
      <LoginDialog onClose={() => {}} onSignedIn={() => {}} />,
    )

    expect(document.body.style.overflow).toBe('hidden')

    unmount()

    expect(document.body.style.overflow).toBe('')
  })

  it('signs in with the trimmed email', async () => {
    const user = userEvent.setup()
    const { onSignedIn } = renderDialog()

    await user.type(screen.getByLabelText('Email'), '  frank@example.com  ')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() =>
      expect(onSignedIn).toHaveBeenCalledWith(customer),
    )
    expect(loginCustomer).toHaveBeenCalledWith('frank@example.com')
  })

  it('explains an unknown email', async () => {
    const user = userEvent.setup()
    vi.mocked(loginCustomer).mockRejectedValueOnce(new CustomerLoginError(401))
    const { onSignedIn } = renderDialog()

    await user.type(screen.getByLabelText('Email'), 'nobody@example.com')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We could not find an account with that email.',
    )
    expect(onSignedIn).not.toHaveBeenCalled()
  })

  it('clears the error once the email is edited', async () => {
    const user = userEvent.setup()
    vi.mocked(loginCustomer).mockRejectedValueOnce(new CustomerLoginError(401))
    renderDialog()
    const emailInput = screen.getByLabelText('Email')

    await user.type(emailInput, 'nobody@example.com')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await screen.findByRole('alert')
    expect(emailInput).toHaveAttribute('aria-invalid', 'true')

    await user.type(emailInput, 'x')

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(emailInput).not.toHaveAttribute('aria-invalid')
  })

  it('shows a generic error for other failures', async () => {
    const user = userEvent.setup()
    vi.mocked(loginCustomer).mockRejectedValueOnce(new CustomerLoginError(500))
    renderDialog()

    await user.type(screen.getByLabelText('Email'), 'frank@example.com')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not sign in. Please try again.',
    )
  })

  it('requires an email before submitting', async () => {
    const user = userEvent.setup()
    renderDialog()

    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter your email address.',
    )
    expect(loginCustomer).not.toHaveBeenCalled()
  })

  it('closes with Escape', async () => {
    const user = userEvent.setup()
    const { onClose } = renderDialog()

    await user.keyboard('{Escape}')

    expect(onClose).toHaveBeenCalled()
  })

  it('closes with the cancel button', async () => {
    const user = userEvent.setup()
    const { onClose } = renderDialog()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onClose).toHaveBeenCalled()
  })
})
