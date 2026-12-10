import { useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  CustomerLoginError,
  loginCustomer,
  type Customer,
} from '../api/customers'
import ModalDialog from './ModalDialog'

type LoginDialogProps = {
  onClose: () => void
  onSignedIn: (customer: Customer) => void
  /** Explains why the customer is being asked to sign in. */
  message?: string
}

function LoginDialog({
  onClose,
  onSignedIn,
  message = 'Enter your customer email to continue.',
}: LoginDialogProps) {
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const emailInputRef = useRef<HTMLInputElement>(null)
  const titleId = useId()
  const emailInputId = useId()
  const errorId = useId()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const trimmedEmail = email.trim()

    if (trimmedEmail === '') {
      setError('Enter your email address.')
      return
    }

    setError(null)
    setIsSubmitting(true)

    try {
      const customer = await loginCustomer(trimmedEmail)
      // Reset before notifying the parent: it unmounts this dialog.
      setIsSubmitting(false)
      onSignedIn(customer)
    } catch (reason) {
      setIsSubmitting(false)
      setError(
        reason instanceof CustomerLoginError && reason.status === 401
          ? 'We could not find an account with that email.'
          : 'Could not sign in. Please try again.',
      )
    }
  }

  return (
    <ModalDialog
      labelledBy={titleId}
      onClose={onClose}
      closeDisabled={isSubmitting}
      initialFocusRef={emailInputRef}
    >
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2
            id={titleId}
            className="text-base font-semibold tracking-tight text-gray-900"
          >
            Sign in
          </h2>
          <p className="mt-1 text-sm text-gray-500">{message}</p>
        </div>
        <button
          type="button"
          aria-label="Close sign in dialog"
          onClick={onClose}
          disabled={isSubmitting}
          className="-mr-1 -mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-lg leading-none text-gray-500 hover:bg-gray-100 hover:text-gray-900 disabled:opacity-50"
        >
          ×
        </button>
      </div>

      <form onSubmit={handleSubmit} noValidate>
        <label
          htmlFor={emailInputId}
          className="block text-xs font-medium tracking-wide text-gray-500 uppercase"
        >
          Email
        </label>
        <input
          ref={emailInputRef}
          id={emailInputId}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value)
            if (error) {
              setError(null)
            }
          }}
          disabled={isSubmitting}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="mt-1 w-full rounded-sm border border-gray-200 bg-white px-2.5 py-1.5 text-sm text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 disabled:bg-gray-50"
        />

        {error && (
          <p
            id={errorId}
            role="alert"
            className="mt-2 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-sm border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-sm bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-700 disabled:opacity-50"
          >
            {isSubmitting ? 'Signing in…' : 'Sign in'}
          </button>
        </div>
      </form>
    </ModalDialog>
  )
}

export default LoginDialog
