import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => {
  cleanup()
  // Country selection is persisted; don't let one test leak into the next.
  localStorage.clear()
})
