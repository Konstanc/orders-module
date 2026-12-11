import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import { OrdersApiError } from './api/orders'
import { ProductsApiError } from './api/products'
import { VatApiError } from './api/vat'

/** API errors carry an HTTP status, so callers can tell retryable failures apart. */
function isApiError(
  error: unknown,
): error is ProductsApiError | VatApiError | OrdersApiError {
  return (
    error instanceof ProductsApiError ||
    error instanceof VatApiError ||
    error instanceof OrdersApiError
  )
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Retry once, but only for failures that can plausibly recover. A 4xx
      // means the request itself is wrong, so retrying just delays the error.
      retry: (failureCount, error) =>
        failureCount < 1 && (!isApiError(error) || error.status >= 500),
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
