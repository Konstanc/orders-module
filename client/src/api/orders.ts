import type {
  CreateOrderRequest,
  Order,
  OrderStatusResponse,
  OrderSummary,
  SimulatePaymentRequest,
} from '../../../server/src/orders/order.contract'

// The contract lives next to the server so both sides cannot drift apart.
export type {
  CreateOrderItemRequest,
  CreateOrderRequest,
  Order,
  OrderItem,
  OrderStatusResponse,
  OrderSummary,
  SimulatePaymentRequest,
} from '../../../server/src/orders/order.contract'

const API_BASE_URL = import.meta.env.VITE_API_URL ?? '/api'

/**
 * Error carrying the HTTP status so the UI can tell a validation failure from
 * a transient outage. The server's message is preferred when it is available.
 */
export class OrdersApiError extends Error {
  readonly status: number

  constructor(status: number, message?: string) {
    super(message ?? `Order request failed (${status})`)
    this.name = 'OrdersApiError'
    this.status = status
  }
}

type RequestOptions = {
  signal?: AbortSignal
}

function readHeader(email: string): HeadersInit {
  return { 'X-Customer-Email': email }
}

/** Nest validation errors arrive as a string or an array of strings. */
function readServerMessage(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null || !('message' in body)) {
    return undefined
  }

  const message = body.message

  if (typeof message === 'string') {
    return message
  }

  if (Array.isArray(message)) {
    return message.filter((entry): entry is string => typeof entry === 'string').join(', ')
  }

  return undefined
}

async function parseError(response: Response): Promise<OrdersApiError> {
  let message: string | undefined

  try {
    message = readServerMessage(await response.json())
  } catch {
    // A non-JSON error body is fine; the status still explains the failure.
  }

  return new OrdersApiError(response.status, message)
}

async function requestJson<T>(
  path: string,
  email: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...readHeader(email),
      ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...init.headers,
    },
  })

  if (!response.ok) {
    throw await parseError(response)
  }

  return (await response.json()) as T
}

export function createOrder(
  email: string,
  request: CreateOrderRequest,
  { signal }: RequestOptions = {},
): Promise<Order> {
  return requestJson<Order>('/orders', email, {
    method: 'POST',
    body: JSON.stringify(request),
    signal,
  })
}

export function fetchOrders(
  email: string,
  { signal }: RequestOptions = {},
): Promise<OrderSummary[]> {
  return requestJson<OrderSummary[]>('/orders', email, { signal })
}

export function fetchOrder(
  email: string,
  orderId: string,
  { signal }: RequestOptions = {},
): Promise<Order> {
  return requestJson<Order>(`/orders/${orderId}`, email, { signal })
}

export function fetchOrderStatus(
  email: string,
  orderId: string,
  { signal }: RequestOptions = {},
): Promise<OrderStatusResponse> {
  return requestJson<OrderStatusResponse>(`/orders/${orderId}/status`, email, {
    signal,
  })
}

export function simulatePayment(
  email: string,
  orderId: string,
  outcome: SimulatePaymentRequest['outcome'],
  { signal }: RequestOptions = {},
): Promise<Order> {
  return requestJson<Order>(`/orders/${orderId}/payments/simulate`, email, {
    method: 'POST',
    body: JSON.stringify({ outcome }),
    signal,
  })
}

export function requestRefund(
  email: string,
  orderId: string,
  { signal }: RequestOptions = {},
): Promise<Order> {
  return requestJson<Order>(`/orders/${orderId}/refunds`, email, {
    method: 'POST',
    signal,
  })
}
