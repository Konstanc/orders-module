import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  CustomerLoginError,
  loginCustomer,
  type Customer,
} from '../api/customers'

type LoginDialogProps = {
  onClose: () => void
  onSignedIn: (customer: Customer) => void
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

function LoginDialog({ onClose, onSignedIn }: LoginDialogProps) {
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  const emailInputRef = useRef<HTMLInputElement>(null)
  const titleId = useId()
  const emailInputId = useId()
  const errorId = useId()

  // Put the cursor straight into the only field the dialog needs, and give
  // focus back to the button that opened the dialog when it closes.
  useEffect(() => {
    const previouslyFocused = document.activeElement
    emailInputRef.current?.focus()

    return () => {
      if (
        previouslyFocused instanceof HTMLElement &&
        previouslyFocused.isConnected
      ) {
        previouslyFocused.focus()
      }
    }
  }, [])

  // A modal dialog must not let the page scroll behind it.
  useEffect(() => {
    const { style } = document.body
    const previousOverflow = style.overflow
    style.overflow = 'hidden'

    return () => {
      style.overflow = previousOverflow
    }
  }, [])

  // Escape closes the dialog; Tab cycles through its controls only.
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (!isSubmitting) {
          onClose()
        }
        return
      }

      if (event.key !== 'Tab') {
        return
      }

      const dialog = dialogRef.current

      if (!dialog) {
        return
      }

      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      )

      if (focusable.length === 0) {
        event.preventDefault()
        dialog.focus()
        return
      }

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement

      if (!dialog.contains(active)) {
        event.preventDefault()
        first.focus()
        return
      }

      if (event.shiftKey && active === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isSubmitting, onClose])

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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 p-4"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose()
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="w-full max-w-sm rounded border border-gray-200 bg-white p-5 shadow-xl focus:outline-none"
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2
              id={titleId}
              className="text-base font-semibold tracking-tight text-gray-900"
            >
              Sign in
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              Enter your customer email to continue.
            </p>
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
      </div>
    </div>
  )
}

export default LoginDialog
