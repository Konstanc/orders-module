import { useEffect, useLayoutEffect, useRef } from 'react'
import type { ReactNode, RefObject } from 'react'

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

type ModalDialogProps = {
  labelledBy: string
  onClose: () => void
  /** Prevents closing, e.g. while a form inside the dialog is submitting. */
  closeDisabled?: boolean
  /** Element that receives focus when the dialog opens. */
  initialFocusRef?: RefObject<HTMLElement | null>
  panelClassName?: string
  children: ReactNode
}

function ModalDialog({
  labelledBy,
  onClose,
  closeDisabled = false,
  initialFocusRef,
  panelClassName = 'max-w-sm',
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const previouslyFocusedRef = useRef<HTMLElement | null>(null)

  // Move focus into the dialog and give it back to the opener on close.
  // Capture the opener only once the dialog is mounted: when one dialog
  // replaces another, the outgoing dialog has already restored focus to its
  // own opener by then, and that is the element worth returning to.
  useLayoutEffect(() => {
    previouslyFocusedRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null

    const target = initialFocusRef?.current ?? dialogRef.current
    target?.focus()

    return () => {
      const previouslyFocused = previouslyFocusedRef.current

      if (previouslyFocused?.isConnected) {
        previouslyFocused.focus()
      }
    }
  }, [initialFocusRef])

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
        if (!closeDisabled) {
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

      if (
        !(active instanceof HTMLElement) ||
        !dialog.contains(active) ||
        !focusable.includes(active)
      ) {
        event.preventDefault()
        const next = event.shiftKey ? last : first
        next.focus()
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
  }, [closeDisabled, onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 p-4"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget && !closeDisabled) {
          onClose()
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className={`max-h-[calc(100vh-2rem)] w-full overflow-y-auto rounded border border-gray-200 bg-white p-5 shadow-xl focus:outline-none ${panelClassName}`}
      >
        {children}
      </div>
    </div>
  )
}

export default ModalDialog
