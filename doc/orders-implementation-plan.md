# Orders Module — Corrected Implementation Plan

This replaces the earlier draft. It keeps the same product direction (email-based demo
identity, Postgres snapshots, server-authoritative pricing, explicit payment simulation,
and asynchronous notifications) but fixes the correctness issues found in the draft.

## 0. Decisions and corrections applied

- **Identity is always `X-Customer-Email`.** No `customerEmail` in request bodies.
- **The database is the source of truth for expiry and notifications.** A periodic DB
  sweep is the guaranteed mechanism; BullMQ delayed jobs are an optimization.
- **The DB sweep is independent of BullMQ.** `ORDER_RECONCILIATION_ENABLED` controls the
  sweep; `BACKGROUND_JOBS_ENABLED` controls only BullMQ producers/workers. Turning Redis
  off must never disable expiry or confirmation email delivery.
- **All payment, failure, refund, and expiry transitions are serialised.** Each
  transition runs in a transaction that locks the order row (`SELECT ... FOR UPDATE`) or
  uses a conditional `UPDATE ... WHERE ... RETURNING`; read-check-write is not allowed.
  This prevents success-vs-failure and success-vs-expiry races.
- **Deadline checks and timestamps use the database clock.** `expires_at` is computed
  with SQL `now()`, and `availableActions` is derived from the same clock.
- **BullMQ job IDs never contain `:`.** Use `expiry-${orderId}` and
  `confirmation-${orderId}`.
- **Early expiry jobs are rescheduled in place** with `job.moveToDelayed()` and
  `DelayedError`, using a relative delay derived from the database clock; they are never
  re-added with the same ID while active and never passed an absolute database timestamp.
- **Email enqueueing never blocks the payment response.** The outbox row is written in the
  payment transaction through a savepoint (or in a separate transaction immediately after
  commit) so a notification-write failure cannot roll back a successful payment;
  enqueueing is fire-and-forget with error logging, and reconciliation repairs a missing
  outbox row.
- **Outbox rows stay `pending` through transient failures.** They become `failed` only
  for permanent errors; exhausted transient retries remain pending and are retried by
  reconciliation (re-enqueued or sent directly), so a long outage does not silently drop a
  notification.
- **Missing confirmations are repairable.** Reconciliation inserts an outbox row for an
  order with `paid_at is not null` that has none, and the idempotent payment-success path
  also ensures the row exists.
- **Client and server cart rules are aligned** for unavailable lines, no-op coupons,
  stock quantity, VAT rounding, and order-currency formatting.
- **`BACKGROUND_JOBS_ENABLED=false` uses an explicit no-op jobs implementation**, so
  the app boots without Redis and without unresolved queue injections.
- **Schema snapshots support product deletion and nullable categories.**
- **Database checks enforce status/payment consistency and the full-refund amount**, so an
  invalid mixed state cannot be persisted even if application code regresses.
- **New shared contract files are added to the client tsconfig include lists.**
- **Email delivery is independent of BullMQ too.** The DB sweep is the primary
  notification mechanism: when BullMQ is disabled it sends due outbox rows directly
  through `SimulatedEmailService`; when BullMQ is enabled it re-enqueues them instead of
  sending them itself. With BullMQ enabled but Redis down, the row stays `pending` (not
  lost) until Redis returns; with BullMQ disabled, delivery does not depend on Redis at
  all.
- **The reconciliation contract is explicit.** The `OrderJobs` port exposes the job-state
  inspection, re-add, and failed-job removal operations the sweep needs; reconciliation
  never reaches into BullMQ directly.
- **Customer lookup is not forced into the pricing transaction.** `CustomersService` may
  accept an optional transaction executor for placement, or the order service may load
  the customer before opening the transaction. The plan picks one approach and does not
  both reuse the service and require a transaction it does not support.
- **BullMQ modules are conditionally imported.** `BACKGROUND_JOBS_ENABLED=false` skips
  `BullModule.forRoot` and `registerQueue` entirely, so the app does not even construct a
  Redis connection at boot.
- **Outbox rendering is pure and cannot block payment.** The renderer performs no I/O;
  an outbox insert or rendering failure is logged and repaired by reconciliation rather
  than making the payment transition fail.
- **Numeric columns use Drizzle `mode: 'number'`.** Rate and percentage columns return
  numbers, matching the existing `discountCoupons.discountPercentage`.
- **Coupon lookup is case-insensitive on the server**, matching the client.

---

## 1. Shared contract

Create `server/src/orders/order.contract.ts` with no runtime dependencies, following
`customer.contract.ts`, `product.contract.ts`, and `vat.contract.ts`.

```ts
import type { CountryCode } from '../common/country.contract.js';
import type { Category } from '../products/product.contract.js';
import type { CustomerCurrency } from '../customers/customer.contract.js';

export type OrderStatus =
  | 'awaiting_payment'
  | 'confirmed'
  | 'expired'
  | 'refunded';

export type PaymentStatus =
  | 'pending'
  | 'failed'
  | 'paid'
  | 'expired'
  | 'refunded';

export type EmailStatus = 'pending' | 'sent' | 'failed';

export type OrderCoupon = {
  code: string;
  discountPercentage: number;
} | null;

export type OrderActions = {
  canPay: boolean;
  canRefund: boolean;
};

export type OrderItem = {
  productId: string | null;
  name: string;
  category: Category | null;
  quantity: number;
  unitPriceMinor: number;
  lineSubtotalMinor: number;
  discountMinor: number;
  vatRatePercent: number;
  vatMinor: number;
  lineTotalMinor: number;
};

export type Order = {
  id: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  deliveryCountry: CountryCode;
  currency: CustomerCurrency;
  items: OrderItem[];
  subtotalMinor: number;
  discountMinor: number;
  vatMinor: number;
  totalMinor: number;
  vatRatePercent: number;
  coupon: OrderCoupon;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  paidAt: string | null;
  refundedAt: string | null;
  refundAmountMinor: number | null;
  availableActions: OrderActions;
};

export type OrderSummary = {
  id: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  deliveryCountry: CountryCode;
  currency: CustomerCurrency;
  /** Total units in the order (sum of item quantities), not the number of lines. */
  unitCount: number;
  totalMinor: number;
  createdAt: string;
  expiresAt: string;
};

export type OrderStatusResponse = {
  id: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  expiresAt: string;
  paidAt: string | null;
  refundedAt: string | null;
  availableActions: OrderActions;
};

export type CreateOrderItemRequest = {
  productId: string;
  quantity: number;
};

export type CreateOrderRequest = {
  country: CountryCode;
  items: CreateOrderItemRequest[];
  couponCode?: string;
};

export type SimulatePaymentRequest = {
  outcome: 'success' | 'failure';
};
```

Add compile-time guards in `server/src/db/schema.ts`, like the existing country,
currency, and category guards:

```ts
export type OrderStatusMatchesApiContract = AssertTrue<
  [OrderStatus] extends [ApiOrderStatus]
    ? [ApiOrderStatus] extends [OrderStatus]
      ? true
      : false
    : false
>;
```

Do the same for `PaymentStatus` and `EmailStatus`.

The client imports these types type-only from the server contract, as it already does
for customers, products, and VAT.

Add `../server/src/orders/order.contract.ts` to the `include` lists in
`client/tsconfig.app.json` and `client/tsconfig.test.json`, matching the existing
contract entries.

---

## 2. Database schema

Add to `server/src/db/schema.ts` and generate the migration with:

```bash
npm run db:generate -- --name orders
```

Expected file: `server/drizzle/0001_orders.sql`.

### Enums

```ts
order_status     : 'awaiting_payment' | 'confirmed' | 'expired' | 'refunded'
payment_status   : 'pending' | 'failed' | 'paid' | 'expired' | 'refunded'
email_status     : 'pending' | 'sent' | 'failed'
order_email_type : 'order_confirmation'
```

### `orders`

| Column | Type / rules |
|---|---|
| `id` | uuid PK |
| `customer_id` | FK `customers.id`, `ON DELETE RESTRICT` |
| `status` | `order_status`, default `awaiting_payment` |
| `payment_status` | `payment_status`, default `pending` |
| `delivery_country` | `delivery_country` enum |
| `currency` | `order_currency` enum |
| `subtotal_minor` | integer, non-negative |
| `discount_minor` | integer, non-negative, `<= subtotal_minor` |
| `vat_minor` | integer, non-negative |
| `total_minor` | integer, `= subtotal_minor - discount_minor + vat_minor` |
| `vat_rate_percent` | `numeric(5, 2)` `mode: 'number'`, rate snapshot for the delivery country |
| `coupon_code` | text, nullable |
| `coupon_discount_percentage` | `numeric(5, 2)` `mode: 'number'`, nullable |
| `created_at` | timestamptz, default now |
| `updated_at` | timestamptz, default now; updated on every transition |
| `expires_at` | timestamptz, set explicitly by the application |
| `paid_at` | timestamptz, nullable |
| `refunded_at` | timestamptz, nullable |
| `refund_amount_minor` | integer, nullable |

Constraints:

- All amounts non-negative.
- `discount_minor <= subtotal_minor`.
- `total_minor = subtotal_minor - discount_minor + vat_minor`.
- `vat_rate_percent >= 0 and vat_rate_percent <= 100`.
- `refund_amount_minor` is null unless the order is refunded; when it is refunded it
  equals `total_minor`.
- Country/currency consistency:
  `(delivery_country = 'GB' and currency = 'GBP') or
   (delivery_country = 'IE' and currency = 'EUR')`.
- Status/payment-status consistency:
  `(status = 'awaiting_payment' and payment_status in ('pending', 'failed')) or
   (status = 'confirmed' and payment_status = 'paid') or
   (status = 'expired' and payment_status = 'expired') or
   (status = 'refunded' and payment_status = 'refunded')`.
- `coupon_code` and `coupon_discount_percentage` are both null or both non-null.

Indexes:

- `(customer_id, created_at desc)` for order history.
- `(expires_at) where status = 'awaiting_payment'` (partial index) for expiry
  reconciliation. A plain `(status, expires_at)` index also works, but the partial index
  stays small as most orders leave `awaiting_payment`.
- `(paid_at) where paid_at is not null` (partial index) for the bounded missing-
  confirmation repair scan.

**Important:** do not use a database default for `expires_at`. Insert it with a
parameterized SQL expression computed from the database clock, for example
`now() + ($1 * interval '1 minute')` with the validated timeout as `$1`, and return the
stored value (`RETURNING expires_at`) so the API response uses exactly the deadline that
was written. Do not interpolate the timeout into the SQL string and do not compute the
deadline with `Date.now()`. A hard-coded 10-minute default would drift from configuration.

When scheduling BullMQ, derive the delay from the database rather than subtracting two
clocks. Select the remaining duration in the same query, for example
`extract(epoch from (expires_at - now())) * 1000 as expires_in_ms`, coerce the PostgreSQL
numeric result to a number, and pass that to the jobs port. The API response still
returns `expires_at`; the client countdown is display-only.

`updated_at` must be set explicitly on payment, refund, expiry, and bulk reconciliation
updates. A Drizzle `$onUpdate` is fine for ORM writes but not for raw SQL sweeps.

### `order_items`

Snapshot every product so historical orders survive catalogue changes.

| Column | Type / rules |
|---|---|
| `id` | uuid PK |
| `order_id` | FK `orders.id`, `ON DELETE CASCADE` |
| `product_id` | uuid, nullable, FK `products.id`, `ON DELETE SET NULL` |
| `name` | text, snapshot |
| `category` | `category` enum, **nullable** (`products.category` is nullable) |
| `quantity` | integer, `1..99` |
| `unit_price_minor` | integer, non-negative |
| `line_subtotal_minor` | integer, non-negative |
| `discount_minor` | integer, non-negative, `<= line_subtotal_minor` |
| `vat_rate_percent` | `numeric(5, 2)` `mode: 'number'` |
| `vat_minor` | integer, non-negative |
| `line_total_minor` | integer, `= line_subtotal_minor - discount_minor + vat_minor` |

Constraints:

- `quantity > 0` and `quantity <= 99`.
- All amounts non-negative.
- `vat_rate_percent >= 0 and vat_rate_percent <= 100`.
- Line discount does not exceed the line subtotal.
- Line total formula as above.
- Unique `(order_id, product_id)`. The unique index also serves lookups by `order_id`, so
  no separate `order_items(order_id)` index is needed.
- Index `order_items(product_id)` for `ON DELETE SET NULL` performance when a product is
  deleted.

`product_id` must be nullable so deleting a product does not delete or corrupt order
history. The name, category, and price are snapshots and remain available.

### `order_emails` (transactional outbox)

| Column | Type / rules |
|---|---|
| `id` | uuid PK |
| `order_id` | FK `orders.id`, `ON DELETE CASCADE` |
| `type` | `order_email_type` enum, `order_confirmation` |
| `recipient_email` | text, snapshot of the customer email |
| `subject` | text |
| `body` | text, full rendered plain-text order details |
| `status` | `email_status`, default `pending` |
| `attempts` | integer, default 0 |
| `last_error` | text, nullable |
| `next_attempt_at` | timestamptz, nullable |
| `created_at` | timestamptz, default now |
| `sent_at` | timestamptz, nullable |

Constraints/indexes:

- Unique `(order_id, type)` so a retried payment cannot create a second confirmation.
- Index `(status, next_attempt_at)` for reconciliation.
- `attempts >= 0`.

### Relations

Add Drizzle relations for customer → orders, orders → customer, orders → items,
orders → emails, and order items → product. `order_items.product_id` is nullable, so do
not mark the product relation as required.

---

## 3. Lifecycle and transition rules

| Event | Order status | Payment status |
|---|---|---|
| Order placed | `awaiting_payment` | `pending` |
| Payment simulation fails | `awaiting_payment` | `failed` |
| Payment simulation succeeds | `confirmed` | `paid` |
| Deadline passes unpaid | `expired` | `expired` |
| Full refund requested | `refunded` | `refunded` |

### Transition serialisation

Every transition is a single serialised transaction. Either lock the row first:

```sql
select * from orders where id = $1 for update;
```

then re-read and check the current status, payment status, and deadline; or perform one
conditional update:

```sql
update orders
set status = 'confirmed', payment_status = 'paid', paid_at = now(), updated_at = now()
where id = $1
  and status = 'awaiting_payment'
  and payment_status in ('pending', 'failed')
  and expires_at > now()
returning *;
```

Never read a row, decide in application code, and then update without one of those
guards. In particular, a success simulation and a failure simulation must not both read
`pending` and then write different statuses, and a payment success must not race the
expiry sweep. Set `status`, `payment_status`, and the timestamp columns in one `UPDATE` so
the status/payment-status consistency check never sees an intermediate row. That check is
a final safety net, not a substitute for serialisation.

### Payment success

Lock the order row and re-read it before checking. Allowed when:

- Order status is `awaiting_payment`.
- Payment status is `pending` or `failed`.
- `expires_at > now()` using the database clock.

Results:

- Update order to `confirmed` / `paid`, set `paid_at` and `updated_at`.
- Render the email subject and body with a **pure function** (no I/O, no network) from the
  order snapshot.
- Insert the `order_emails` row with `onConflictDoNothing` inside a nested
  transaction/savepoint (or in a separate transaction immediately after commit). If the
  insert fails, roll back only the notification write, log it, and still commit the
  payment; reconciliation repairs the missing row. Do not turn a notification-write
  failure into a failed payment.
- Commit, then enqueue the email without blocking the response.
- Log the simulated payment.

If the order is already `confirmed` / `paid`, still ensure the outbox row exists
(`insert ... onConflictDoNothing`). If the row is `pending`, enqueue it fire-and-forget;
if it is already `sent` or `failed`, do not enqueue. Return the current order (idempotent
200). A repeated enqueue for a pending row is deduplicated by the
`confirmation-${orderId}` job ID.

If the order is `expired`, `refunded`, or the deadline has passed while still
`awaiting_payment`, return 409. If it is past the deadline, also transition it to
`expired` / `expired` in the same transaction, using the same lock or conditional update,
so the stored state is accurate.

### Payment failure

Lock the order row and re-read it. Allowed under the same conditions as payment success,
except the order remains `awaiting_payment` and payment status becomes `failed`; set
`updated_at`. The customer may retry until expiry. Failure on an already-paid, refunded,
or expired order returns 409. If the deadline has passed while the order is still
`awaiting_payment`, transition it to `expired` / `expired` and return 409 instead of
writing `failed`.

### Expiry

- The worker or DB sweep re-checks the order under a row lock or via a conditional
  update.
- Still `awaiting_payment` and `expires_at <= now()`: set `expired` / `expired` and
  update `updated_at`.
- `confirmed`, `refunded`, or `expired`: no-op.
- A delayed job that fires early reschedules in place; it does not re-add its own job ID.
- The worker and the sweep use the same conditional predicate, so they cannot produce
  different outcomes for the same order.

### Refund

- Lock the order row and re-read it.
- Allowed only when order status is `confirmed` and payment status is `paid`.
- Always the full `total_minor`; set `refund_amount_minor = total_minor`.
- Set order `refunded`, payment `refunded`, `refunded_at`, and `updated_at`.
- Repeated refund on an already-refunded order returns the current order
  (idempotent 200).
- Refund on unpaid, expired, or failed orders returns 409.
- Log the simulated refund.

### Available actions

Compute on the server at response time using the database clock, for example by selecting
`expires_at > now() as can_pay` in the same query that reads the order. Do not mix a
JavaScript `Date.now()` with the database clock used by the transition checks.

```ts
canPay =
  status === 'awaiting_payment' &&
  (paymentStatus === 'pending' || paymentStatus === 'failed') &&
  expiresAt > databaseNow;

canRefund =
  status === 'confirmed' &&
  paymentStatus === 'paid';
```

Do not infer these flags in the client.

There is a short window (up to one reconciliation interval) where an overdue order is
still stored as `awaiting_payment` but `canPay` is already false. The UI should treat
`canPay === false` as "payment window closed" for that order and may show an
"expired" presentation from the deadline even before the sweep writes the status. The
stored status is still authoritative for actions and responses.

### Customer counters

`completedOrdersCount` and `abandonedOrdersCount` are legacy seed fields. For this
iteration, leave them untouched and document them as demo fields. Do not display them
in the new order UI. Maintaining them can be a follow-up if they are meant to be real
statistics.

---

## 4. Server API

All order endpoints identify the customer with the demo-only header:

```http
X-Customer-Email: frank.herbert@dune.com
```

The server uses the existing case-insensitive lookup in
`server/src/customers/customers.service.ts`.

`CustomersModule` must export `CustomersService` and `VatModule` must export `VatService`
(currently neither does), or the order service must query the database directly. Do not
duplicate the email lookup. `VatService` supplies the rate snapshot. For placement, add a
focused `ProductsService.findByIds(...)` (and export it) or load products directly inside
the pricing transaction; `findAll()` is not sufficient because order validation must
distinguish missing products from unavailable ones.

`CustomersService.findByEmail` currently uses the root Drizzle instance, not a
transaction. Pick one of these approaches explicitly:

1. Add an optional executor parameter (`findByEmail(email, executor = this.db)`) and pass
   the placement transaction from the order service. Refactor the coupon query the same
   way.
2. Look the customer up before opening the pricing transaction. This is simpler and fine:
   the customer row does not change during placement, and the transaction is still atomic
   for the order and item inserts.

Do not claim the customer is loaded inside the placement transaction while calling a
service that cannot join it.

- Missing or malformed header → 401.
- Unknown email → 401.
- Another customer's order → 404.
- Invalid UUID in the path → 404 (use `ParseUUIDPipe` with a 404 error status).

This is not authentication; document that clearly in OpenAPI and the README.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/orders` | Place an order |
| `GET` | `/api/orders` | List the customer's orders, newest first |
| `GET` | `/api/orders/:orderId` | Full order details |
| `GET` | `/api/orders/:orderId/status` | Lightweight status check |
| `POST` | `/api/orders/:orderId/payments/simulate` | Simulate `success` or `failure` |
| `POST` | `/api/orders/:orderId/refunds` | Request a full refund |

### Place order request

```json
{
  "country": "GB",
  "items": [
    { "productId": "9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e01", "quantity": 2 }
  ],
  "couponCode": "ALL25"
}
```

There is **no** `customerEmail` field in the body. The header is the only identity
input.

### Response shapes

Use the shared `Order`, `OrderSummary`, and `OrderStatusResponse` types from the
contract. Include `availableActions` in the detail and status responses. The list
endpoint returns summaries with unit count and total.

### Request validation

Use DTOs with the already-installed `class-validator` and `class-transformer` packages,
and a route-level `ValidationPipe`:

```ts
new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
})
```

DTO essentials:

- `country`: `@IsIn(['GB', 'IE'])`.
- `items`: non-empty array of nested DTOs.
- `productId`: `@IsUUID()`.
- `quantity`: `@IsInt()`, `@Min(1)`, `@Max(99)`.
- `couponCode`: optional non-empty string.
- `outcome`: `@IsIn(['success', 'failure'])`.

Alternatively, add Zod and use `StandardSchemaValidationPipe`, as suggested by
`server/AGENTS.md`. Do not hand-roll nested body validation.

### Status codes

- `POST /orders` returns 201.
- Payment simulation and refund endpoints return 200.
- `400`: invalid body, duplicate product IDs, invalid/unknown product, missing price
  in the selected currency, invalid quantity, quantity above stock, invalid or
  inapplicable coupon.
- `401`: missing or unknown customer email.
- `404`: order not found or not owned.
- `409`: payment failure on a paid, refunded, or expired order; payment success on a
  refunded or expired order; payment after the deadline; refund on an
  unpaid/expired/failed order.
- `200`: idempotent payment success on an already-paid order; idempotent refund on an
  already-refunded order.

Order placement itself is not idempotent. The UI disables double submission; a future
idempotency key is out of scope, and the API must document that a retried POST can create
a second order.

---

## 5. Pricing and order placement

Server-side pricing is authoritative. The client sends only product IDs, quantities,
country, and an optional coupon code.

Inside one database transaction:

1. Load products, prices, and the coupon. Load the customer before the transaction or
   through the transaction-aware overload described in section 4; do not call `findAll()`
   and filter products in memory. Use a `findByIds` lookup or an explicit query.
2. Validate the request:
   - No duplicate product IDs.
   - Quantity `1..99`.
   - Product exists.
   - Product has a non-negative integer price in the selected currency.
   - Product is in stock or `allowSellingWhenOutOfStock` is true.
   - `quantity <= inStock` unless `allowSellingWhenOutOfStock` is true.
   - Coupon belongs to the customer, is not expired, and has a valid percentage
     (`0 < percentage <= 100`).
   - Coupon code matching is case-insensitive, matching the client, and the canonical
     database code is stored in the order.
   - Coupon category applies to at least one ordered line; otherwise reject with 400.
   - At least one line has a positive rounded discount; otherwise reject with 400.
   - Normalize the coupon code and store the canonical database code.
3. Derive currency from the country: `GB → GBP`, `IE → EUR`. Do not trust a
   client-supplied currency. The customer's `orderCurrency` is not used here because
   the storefront lets the customer change delivery country.
4. Calculate per line:
   - `lineSubtotal = unitPrice × quantity`
   - `lineDiscount = round(lineSubtotal × couponPercentage / 100)` when eligible
   - `lineVat = round((lineSubtotal - lineDiscount) × vatRate / 100)`
   - `lineTotal = lineSubtotal - lineDiscount + lineVat`
5. Sum line values into the order totals.
6. Insert the order and all items in the same transaction. Compute `expires_at` with the
   database clock (`now() + $timeout * interval '1 minute'`) and return both
   `expires_at` and `expires_in_ms = extract(epoch from (expires_at - now())) * 1000`.
   Use `expires_at` for the API response and `expires_in_ms` for the job delay.
7. Commit.
8. Enqueue the expiry job without blocking the response: fire-and-forget with error
   logging, passing the database-derived `expiresInMs`. The DB reconciliation sweep is
   the fallback if Redis is unavailable or BullMQ is disabled.

No stock decrement and no coupon consumption are performed in this iteration. The
stock check is best-effort and can oversell under concurrency; document that.

### Client alignment rules

- **Unavailable lines:** the client excludes cart lines without a price in the selected
  country from the create-order request and tells the customer they are excluded from
  the order. If no lines remain, the Place order button is hidden.
- **No-op coupon:** if the applied coupon produces zero discount, disable Place order
  and show a clear message. The server also rejects this case defensively.
- **Quantity:** the client keeps its stock-based cap, but the server revalidates
  quantity against current stock.
- **VAT rounding:** the client must sum per-line VAT after per-line discounts, matching
  the server, rather than calculating VAT on the discounted total when a discount
  exists.
- **Displayed totals are estimates:** if a price or VAT rate changes between catalogue
  load and placement, the cart total can differ from the order. The client navigates to
  the created order after a successful POST and shows the server response as
  authoritative. Do not try to reconcile a stale cart total silently.

---

## 6. Background processing

### Architecture

- **Primary guarantee:** a periodic database sweep, controlled by
  `ORDER_RECONCILIATION_ENABLED` (default true), that runs independently of Redis and:
  - bulk-expires overdue `awaiting_payment` orders;
  - repairs missing confirmation outbox rows for orders with `paid_at is not null`
    (including orders later refunded);
  - **processes due pending `order_emails` rows directly through
    `SimulatedEmailService` when BullMQ is disabled**;
  - when BullMQ is enabled, re-adds missing expiry jobs and re-enqueues eligible pending
    `order_emails` rows instead of sending them itself.
- **Optimization:** BullMQ delayed jobs for near-exact expiry and BullMQ retries for
  email latency.
- **Fallback:** if BullMQ is disabled, orders still expire via the DB sweep **and
  confirmation emails are sent directly by the sweep**. The DB, not Redis, is the source of
  truth for notifications. If BullMQ is enabled but Redis is temporarily unavailable, rows
  stay `pending` and are re-enqueued once Redis returns; they are not lost.
- The same rule applies to a temporary Redis outage while `BACKGROUND_JOBS_ENABLED=true`:
  the sweep keeps outbox rows pending and re-enqueues them once BullMQ is reachable. It
  must not mark them `failed` for a transport error.

`BACKGROUND_JOBS_ENABLED` must not gate the sweep. It selects `BullOrderJobs` versus
`NoopOrderJobs`, whether BullMQ workers run, and whether the sweep re-enqueues outbox rows
(BullMQ enabled) or sends them directly (BullMQ disabled). The sweep itself is selected by
`ORDER_RECONCILIATION_ENABLED`.

`BullModule.forRoot(...)` and `registerQueue(...)` must be **conditionally imported** from
the jobs flag, not merely hidden behind a provider. With `BACKGROUND_JOBS_ENABLED=false`
the app must not construct a Redis connection at boot at all. With jobs enabled, configure
producers with `enableOfflineQueue: false` and bounded retries so a down Redis rejects the
fire-and-forget enqueue instead of hanging or crashing the HTTP server.

Use `@nestjs/schedule` for the periodic sweep (first-party package, per
`server/AGENTS.md`). Add it to `package.json` if it is not installed. If adding a
dependency is undesirable, an `OnApplicationBootstrap`/`OnModuleDestroy` interval in a
service is an acceptable alternative; do not rely on a BullMQ repeatable job as the only
reconciliation mechanism.

Before hand-rolling the outbox retry/reconciliation logic, evaluate `@nestjs/outbox`
(also first-party, per `server/AGENTS.md`). The custom `order_emails` table is kept in
this plan because it is small, tailored to the simulated notification, and fits the
existing hand-written Drizzle schema; use `@nestjs/outbox` instead if it covers the
required pending/attempt/terminal states without extra complexity.

### Jobs abstraction

Order services must not inject `@InjectQueue` directly. Introduce a port that covers the
operations both the request path and reconciliation need:

```ts
export type OrderJobState =
  | 'missing'
  | 'waiting'
  | 'delayed'
  | 'active'
  | 'completed'
  | 'failed';

export interface OrderJobs {
  /** Initial scheduling after placement; duration comes from the database. */
  scheduleExpiry(orderId: string, remainingMs: number): Promise<void>;
  /** Re-add an expiry job only if it is missing or finished. */
  ensureExpiryJob(orderId: string, remainingMs: number): Promise<void>;
  /** Enqueue a confirmation email (deduplicated by job ID). */
  enqueueConfirmation(orderId: string): Promise<void>;
  /** Re-add a confirmation job, removing a failed one with the same ID first. */
  ensureConfirmationJob(orderId: string): Promise<void>;
  /** Inspect both queues for reconciliation. */
  getExpiryJobState(orderId: string): Promise<OrderJobState>;
  getConfirmationJobState(orderId: string): Promise<OrderJobState>;
}
```

- `BullOrderJobs`: BullMQ implementation.
- `NoopOrderJobs`: used when `BACKGROUND_JOBS_ENABLED=false`. It implements the scheduling
  methods as no-ops and reports `'missing'` for inspection; reconciliation gates all
  BullMQ work on the config flag and does not interpret that state as "needs repair".

Split inspection into a separate `OrderJobInspector` if that keeps the port smaller; the
important point is that the reconciliation logic is expressed through an interface, not by
injecting BullMQ queues into order services.

The reconciliation scheduler is selected by `ORDER_RECONCILIATION_ENABLED`, not by the
jobs flag. This allows the app to boot without Redis and without unresolved queue
providers while still expiring orders and sending emails. Add a test that boots `AppModule`
with jobs disabled and no Redis, a test that reconciliation still expires orders in that
mode, and a test that a successful payment still produces a simulated confirmation email
with jobs disabled.

### Queue: `order-expiry`

Job ID: `expiry-${orderId}`. Never use a colon.

Add options:

```ts
{
  jobId: `expiry-${orderId}`,
  delay: Math.max(0, remainingMs),
  attempts: 3,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: true,
  removeOnFail: true,
}
```

Use configured retry values where they exist; the values above are the defaults. The delay
is only an optimization: `remainingMs` is computed by the database as
`extract(epoch from (expires_at - now())) * 1000`, never by subtracting two client clocks.
An early fire is still possible, and the worker re-checks against the database clock.

Worker behavior:

1. Open a transaction and lock the order row (`SELECT ... FOR UPDATE`).
2. Re-read the order.
3. If `expired`, `confirmed`, or `refunded`, no-op.
4. If still `awaiting_payment` and `expires_at <= now()` (database clock), set
   `expired` / `expired` and `updated_at`.
5. If still `awaiting_payment` and the deadline is in the future (early fire), finish or
   roll back the transaction so the row lock is released, then reschedule with a
   **relative delay derived from the database**, for example re-select `expires_in_ms` and
   call `await job.moveToDelayed(Date.now() + Math.max(expiresInMs, 1_000), job.token)`
   before throwing `DelayedError`. Never pass an absolute database timestamp to
   `moveToDelayed`: if the worker clock is ahead of the database clock, the timestamp can
   be in the past and the job can spin. Do **not** call `queue.add` with the same job ID
   while the job is active, and do not hold a database lock while calling Redis. If the
   worker cannot obtain a safe remaining duration, let the job finish and leave expiry to
   the sweep.

`removeOnComplete`/`removeOnFail` ensure a finished job does not keep its ID and block a
later reconciliation re-add. The DB sweep remains authoritative even if the job is lost.

### Queue: `order-email`

Job ID: `confirmation-${orderId}`. Never use a colon.

Add options:

```ts
{
  jobId: `confirmation-${orderId}`,
  attempts: ORDER_EMAIL_MAX_ATTEMPTS, // default 5
  backoff: {
    type: 'exponential',
    delay: ORDER_EMAIL_BACKOFF_MS, // default 5000
  },
  removeOnComplete: true,
  removeOnFail: false,
}
```

Payment flow:

1. In the payment transaction, update the order and insert `order_emails` with
   `onConflictDoNothing` inside a nested transaction/savepoint (or insert it in a separate
   transaction immediately after commit). A notification-write failure must not roll back
   the paid transition; reconciliation repairs the missing row.
2. Commit.
3. Enqueue without blocking:

```ts
void this.orderJobs.enqueueConfirmation(orderId).catch((error) => {
  this.logger.error(`Could not enqueue confirmation email for ${orderId}`, error);
});
```

The HTTP response does not wait for Redis. If enqueueing fails, the outbox row is still
pending and reconciliation catches it.

### Outbox semantics

- `pending`: not yet sent; may be waiting for BullMQ or for the next sweep, may have had
  transient failures. This is the durable state; a transient outage never drops the
  notification.
- `sent`: successfully delivered; set `sent_at`.
- `failed`: terminal, only for a permanent/unrecoverable error (for example, an invalid
  recipient). A numeric retry limit for transient errors must not mark the row `failed`.

There are two delivery drivers, sharing one `processOrderEmail(row)` function and the same
`SimulatedEmailService`:

- **BullMQ enabled:** BullMQ's `attempts` setting drives retries. The DB `attempts` and
  `next_attempt_at` columns record what happened and let reconciliation decide when to
  look again; they must not independently declare the row terminal while BullMQ still has
  retries. Have `SimulatedEmailService` throw typed transient and permanent errors so the
  worker can make that distinction explicitly.
- **BullMQ disabled:** the reconciliation sweep is the delivery driver. It selects due
  `pending` rows (`next_attempt_at is null or next_attempt_at <= now()`) with
  `FOR UPDATE SKIP LOCKED`, sends them directly, and applies the same success/transient/
  permanent rules below. Process each row in its own short transaction so the batch does
  not hold many locks at once. There is no job to retry, so a transient failure simply
  schedules the next sweep attempt. Multiple API instances do not send the same row twice
  because the row lock is held while it is processed. Because the mailer is simulated and
  local, holding the lock across the send is acceptable; a future real mail provider should
  add a `sending`/lease state instead of holding a database transaction across network I/O.

The BullMQ worker can detect the final attempt with
`job.attemptsMade + 1 >= (job.opts.attempts ?? 1)`; use that only to decide whether to keep
a transient failure `pending` for reconciliation, not to mark it `failed`.

On each attempt (from either driver), the processor should:

1. Re-read the row.
2. If `sent` or `failed`, return without sending.
3. Send via `SimulatedEmailService`.
4. On success: set `sent`, `sent_at`, clear `last_error` and `next_attempt_at`.
5. On a transient failure: increment `attempts`, set `last_error`, set
   `next_attempt_at = now + backoff`, keep `pending`, and retry (throw in the BullMQ
   worker; return normally in the sweep driver).
6. On a permanent failure: increment `attempts`, set `failed`, set `last_error`, clear
   `next_attempt_at`, and stop retrying (`UnrecoverableError` in the BullMQ worker).
7. If this is the final BullMQ attempt for a transient failure, keep the row `pending`
   with a capped `next_attempt_at` and log it. Let BullMQ mark the job failed;
   reconciliation removes the failed job and re-adds it later. This is what prevents a
   long email outage from losing notifications.

Simulated permanent failures need an explicit trigger, for example a recipient address
that contains a documented marker, or a `EMAIL_SIMULATION_PERMANENT_FAILURE_RATE` setting.
Do not rely only on `EMAIL_SIMULATION_FAILURE_RATE`, which simulates transient failures.

This is at-least-once delivery. A crash after sending but before marking `sent` may
cause a duplicate simulated email; that is preferable to losing the notification.
Document that.

Reconciliation:

- Select due pending rows where `next_attempt_at is null or next_attempt_at <= now()`,
  ordered by `next_attempt_at`, batched (for example `ORDER_OUTBOX_BATCH_SIZE`, default
  100).
- If `BACKGROUND_JOBS_ENABLED=true`, inspect the existing BullMQ job for each row:
  - active/delayed/waiting: leave it alone;
  - completed/missing: re-add `confirmation-${orderId}`;
  - failed but row still pending: remove the failed job, then re-add.
- If `BACKGROUND_JOBS_ENABLED=false`, process due rows directly as described above.
- If BullMQ is enabled but unavailable, leave the row pending and log; the next sweep
  retries. A transport error must not mark the row `failed`.
- Repair missing confirmations: for orders with `paid_at is not null` (including later
  refunded orders) and no `order_emails` row of type `order_confirmation` within the
  repair window, insert one using the same pure renderer and `onConflictDoNothing`, then
  enqueue it when BullMQ is enabled or send it on the next sweep when it is not. This
  covers a lost outbox insert and the idempotent-success path. Bound the scan with
  `ORDER_CONFIRMATION_REPAIR_WINDOW_HOURS` (default 24) or a marker on the order, so the
  sweep does not scan the entire paid-order history every 30 seconds.

### Reconciliation sweep

Run every `ORDER_RECONCILIATION_INTERVAL_MS` (default 30 seconds) when
`ORDER_RECONCILIATION_ENABLED` is true. This is independent of
`BACKGROUND_JOBS_ENABLED` and Redis.

Expire overdue orders in batches so a large backlog does not lock the table for a long
time:

```sql
with due as (
  select id
  from orders
  where status = 'awaiting_payment'
    and expires_at <= now()
  order by expires_at
  limit $1
  for update skip locked
)
update orders as o
set status = 'expired',
    payment_status = 'expired',
    updated_at = now()
from due
where o.id = due.id
returning o.id;
```

`$1` is `ORDER_RECONCILIATION_BATCH_SIZE` (default 100). If a full batch is returned,
continue until fewer than the batch size remain or a bounded number of rounds is reached.

Then:

- Repair missing confirmation rows for orders with `paid_at is not null` inside the
  bounded window.
- When BullMQ is enabled, re-add missing delayed expiry jobs for still-pending orders.
  Inspect the job state first: skip active/delayed/waiting jobs and re-add only when the
  job is missing or finished. Finished expiry jobs are removed by
  `removeOnComplete`/`removeOnFail`, so they do not block the new job ID.
- When BullMQ is enabled, re-enqueue due pending outbox rows as described above. When it
  is disabled, send them directly.
- Use the `OrderJobs`/inspection interface for job state; do not inject BullMQ queues into
  the reconciliation service.
- Log counts of expired orders, repaired confirmations, and sent/re-enqueued emails.

Run the expiry update, the confirmation repair, and the direct outbox send first. Then, in
a separate `try/catch`, perform the BullMQ job checks and re-enqueues only when
`BACKGROUND_JOBS_ENABLED=true`. A Redis error must be logged and must not prevent the
expiry update, the direct outbox send, or the scheduler run.

The sweep must not depend on a customer request or an open browser. It runs entirely on
the server. For this demo it runs in the API process; if every API instance is down,
overdue orders expire on the next start. A production deployment should run the sweep in
a separate always-on worker and use a lock (for example `@nestjs/locks`) or a single
worker so multiple API instances do not duplicate the batch work.

### Configuration

Add to `server/.env.sample` and the local `server/.env`:

```dotenv
# Order payment window
ORDER_PAYMENT_TIMEOUT_MINUTES=10

# Background jobs (BullMQ). Set BACKGROUND_JOBS_ENABLED=false to run without Redis;
# the DB sweep then sends confirmation emails and expires orders directly.
REDIS_URL=redis://:devredispass@localhost:6379
BACKGROUND_JOBS_ENABLED=true
ORDER_EMAIL_MAX_ATTEMPTS=5
ORDER_EMAIL_BACKOFF_MS=5000

# DB reconciliation sweep (must run even when Redis is off)
ORDER_RECONCILIATION_ENABLED=true
ORDER_RECONCILIATION_INTERVAL_MS=30000
ORDER_RECONCILIATION_BATCH_SIZE=100
ORDER_CONFIRMATION_REPAIR_WINDOW_HOURS=24
ORDER_OUTBOX_BATCH_SIZE=100

# Simulated email failures (0 = always succeed)
# The rate below simulates transient failures; the permanent rate is separate so the
# failed/UnrecoverableError path is testable.
EMAIL_SIMULATION_FAILURE_RATE=0
EMAIL_SIMULATION_PERMANENT_FAILURE_RATE=0
```

Validate configuration ranges and fall back to the defaults above when missing or
invalid: `ORDER_PAYMENT_TIMEOUT_MINUTES > 0`, `ORDER_RECONCILIATION_INTERVAL_MS > 0`,
`ORDER_RECONCILIATION_BATCH_SIZE >= 1`,
`ORDER_CONFIRMATION_REPAIR_WINDOW_HOURS > 0`, `ORDER_OUTBOX_BATCH_SIZE >= 1`,
`ORDER_EMAIL_MAX_ATTEMPTS >= 1`, `ORDER_EMAIL_BACKOFF_MS >= 0`,
`EMAIL_SIMULATION_FAILURE_RATE` between `0` and `1`, and
`EMAIL_SIMULATION_PERMANENT_FAILURE_RATE` between `0` and `1`.

Set `BACKGROUND_JOBS_ENABLED=false` and `ORDER_RECONCILIATION_ENABLED=false` in
`server/vitest.config.e2e.ts` so the existing e2e suite boots without Redis and without a
database. Integration tests that exercise expiry or reconciliation use a test Postgres
database and turn reconciliation on.

When jobs are enabled but Redis is unavailable, the app must still start. Because BullMQ
modules are conditionally imported, the disabled mode never opens a connection. In enabled
mode, configure producers to fail fast for enqueueing (bounded retries, offline queue
disabled) and log connection errors instead of crashing the HTTP server.

### Logging

```text
[payment] Simulated payment success order=... amount=...
[payment] Simulated payment failure order=...
[payment] Simulated full refund order=... amount=...
[email] (simulated) To: ... Subject: Order ... confirmed ...
[jobs] Expired 3 overdue orders; repaired 1 confirmation; sent 1 confirmation email (direct)
[jobs] Expired 0 overdue orders; repaired 0 confirmations; re-enqueued 1 confirmation email (BullMQ)
```

---

## 7. Client UI

### Routes

- `/orders` — order history.
- `/orders/:orderId` — order detail.
- Header shows an “Orders” link only when signed in.
- Direct access while signed out shows a sign-in prompt on the requested route. After
  signing in, the customer remains on the intended order page. Do not redirect away and
  lose the destination.

### Session persistence

The existing app keeps the signed-in customer in memory only, so a page reload signs the
customer out and direct access to `/orders/:id` always requires signing in again. Persist
the customer email (for example in `localStorage`) and attempt
`loginCustomer(storedEmail)` on startup; clear it on sign-out and when the restore returns
401. While restoring, keep the app in a loading state rather than briefly rendering the
signed-out prompt or redirecting. This keeps the demo-only identity model while making the
order pages usable across reloads. If persistence is deliberately omitted, document that
reload requires signing in again.

### API client

Create `client/src/api/orders.ts`:

```ts
createOrder(email, request)
fetchOrders(email, { signal })
fetchOrder(email, orderId, { signal })
fetchOrderStatus(email, orderId, { signal })
simulatePayment(email, orderId, outcome)
requestRefund(email, orderId)
```

All requests send:

```http
X-Customer-Email: <email>
```

Add an `OrdersApiError` class carrying the HTTP status. Parse the error message from
the response when available so the UI can show validation errors.

Update the retry predicate in `client/src/main.tsx` to include `OrdersApiError`, so 4xx
order failures are not retried.

Order query keys must include the signed-in email (for example `['orders', email]` and
`['order', email, orderId]`). On sign-out, remove the order queries from the cache so a
different customer cannot see the previous customer's cached orders.

### Place-order flow

Replace the stub in `client/src/App.tsx`.

- If signed out: keep the existing sign-in-first flow. After sign-in, return to the
  cart; the customer clicks Place order again.
- If signed in:
  1. Build the request from the cart, excluding lines without a price in the selected
     country.
  2. If no lines remain, show an error and do not POST.
  3. If the applied coupon produces zero discount **over the lines that will actually
     be ordered**, block placement with a clear message.
  4. Send `country`, `items`, and `couponCode` (no email in the body).
  5. Show a submitting state and disable the button.
  6. On success: clear cart and coupon, close the cart, invalidate order queries, and
     navigate to `/orders/:id`.
  7. On error: show the server message in `CartDialog`; map 401 to a sign-in prompt.
- `CartDialog` receives `isPlacingOrder`, `placeOrderError`, and an async
  `onPlaceOrder`.
- Update the “items not available” message to say those lines are excluded from the
  order, not just from the total.
- Disable Place order while submitting, while VAT is pending, and while the applied
  coupon is a no-op.

### Orders list page

Create `client/src/pages/OrdersPage.tsx`:

- Fetch `/api/orders` for the signed-in customer.
- Show order reference, date, order/payment status badges, unit count, and total.
- Link each row to its detail page.
- Handle loading, empty, and error states in the existing visual style.
- If signed out, show the sign-in prompt.

### Order detail page

Create `client/src/pages/OrderDetailPage.tsx`:

- Fetch full order details.
- Show statuses, delivery country/currency, created date, and expiry countdown while
  pending.
- Items table: product, quantity, unit price, line subtotal, discount, VAT, line total.
- Totals: subtotal, discount with coupon code/percentage, VAT with rate, total payable.
- Use the order's snapshot `currency` and `deliveryCountry` for every amount. Do not use
  the currently selected header country to format historical orders.
- Payment simulation panel while retryable, driven by `availableActions.canPay`, not by
  the raw status alone:
  - “Pay now (simulate success)”
  - “Simulate failed payment”
- If `status === 'awaiting_payment'` but `availableActions.canPay === false` (the sweep has
  not written the expiry yet), show the payment-window-closed presentation and no payment
  actions, matching section 3.
- Paid orders show “Request full refund” with a confirmation dialog showing the exact
  amount in the order currency.
- Expired orders explain the payment window closed and show no payment actions.
- Refunded orders show refund date and amount.
- Poll `/status` every few seconds while `canPay` is true. Stop when the status becomes
  terminal or `canPay` becomes false, and invalidate/refetch the detail when it changes.
  The countdown is display-only; expiry remains server-driven.
- Disable action buttons while a request is in flight and show errors inline.

### Order helpers

Create `client/src/lib/orders.ts`:

- `getOrderStatusLabel(status)` and `getPaymentStatusLabel(status)`.
- `getShortOrderReference(id)`.
- `getRemainingTime(expiresAt, now)` returning a label and an expired flag.
- `formatOrderAmount(order, amountMinor)` using `order.deliveryCountry` for the locale
  and `order.currency` for the currency, not the selected header country.
- `buildCreateOrderItems(cartItems, country)` that drops unpriceable lines and maps the
  rest to `{ productId, quantity }`.

Add tests for all helpers.

### Components

- `client/src/components/OrderStatusBadge.tsx`
- `client/src/components/RefundDialog.tsx` (use `ModalDialog` for focus handling)
- Optional: `PaymentSimulationPanel`, `OrderItemsTable`

Update `App.tsx`, `Header.tsx`, and `CartDialog.tsx`.

---

## 8. Documentation

- Extend `server/openapi.yaml`:
  - Tags: Orders, Payments, Refunds.
  - Reusable `X-Customer-Email` header parameter.
  - Schemas: `Order`, `OrderSummary`, `OrderItem`, `OrderCoupon`, `OrderActions`,
    `CreateOrderRequest`, `CreateOrderItem`, `SimulatePaymentRequest`,
    `OrderStatusResponse`.
  - Error responses for 400/401/404/409.
  - Examples based on the seed customer/products.
  - A clear note that the header is demo-only and not authentication.
- Add the new variables to `server/.env.sample` and the local `server/.env`.
- Update `server/README.md` with:
  - Redis and `BACKGROUND_JOBS_ENABLED`, and `ORDER_RECONCILIATION_ENABLED`.
  - That reconciliation runs without Redis; `BACKGROUND_JOBS_ENABLED=false` only disables
    BullMQ, not expiry **or confirmation email delivery** (the sweep sends due outbox rows
    directly in that mode).
  - Default payment timeout.
  - How simulated payment, expiry, and email work.
  - That email delivery is simulated and at-least-once, and that transient failures stay
    pending for reconciliation.
  - That the identity header is demo-only; local-storage persistence is not a session.
  - That stock is validated but not reserved.
  - That order listing is not paginated yet, that the sweep uses bounded batches, and that
    a production deployment should run it in a single dedicated worker.
- Optionally update the root README with the same run notes.

---

## 9. Tests

### Server

- Pricing:
  - subtotal, per-line discount, per-line VAT, totals, rounding;
  - category coupons and no-category coupons;
  - coupon applying to no line is rejected;
  - coupon code matching is case-insensitive and the canonical code is stored;
  - quantity/price/stock validation;
  - duplicate product IDs rejected.
- Placement:
  - unknown customer, invalid/expired/not-owned coupon;
  - unavailable product, missing currency price;
  - quantity outside `1..99`, quantity above stock;
  - order and items inserted atomically with the expected snapshots;
  - customer lookup works in the chosen transaction strategy (outside the transaction or
    through a transaction-aware overload);
  - invalid order UUID in a read/action path returns 404.
- Payment:
  - success, failure/retry, success after expiry rejected;
  - success on refunded/expired rejected; failure on paid/refunded/expired rejected;
  - payment after the deadline transitions the order to expired;
  - idempotent success on paid order;
  - idempotent success creates a missing outbox row;
  - `availableActions.canPay` respects status and deadline using the database clock;
  - no duplicate outbox row on retry;
  - success-vs-failure race: only one transition wins; the row is never
    `confirmed`/`paid` with `payment_status='failed'` or vice versa;
  - success-vs-expiry race: the row ends either `confirmed`/`paid` or `expired`/`expired`,
    never a mixed state;
  - transitions are protected by a row lock or conditional update (test with concurrent
    requests).
- Expiry:
  - overdue order expires;
  - paid/refunded orders untouched;
  - early job reschedules via `moveToDelayed` with a positive relative delay, never an
    absolute database timestamp;
  - sweep is idempotent and processes a backlog in batches;
  - sweep expires orders with `BACKGROUND_JOBS_ENABLED=false` when
    `ORDER_RECONCILIATION_ENABLED=true`.
- Email:
  - renderer is pure and contains order details;
  - worker or direct sweep marks sent;
  - transient failure keeps `pending`, increments attempts, sets `next_attempt_at`;
  - exhausted transient attempts leave the row `pending` for reconciliation;
  - permanent failure marks `failed` (using the permanent simulation trigger);
  - reconciliation re-enqueues eligible pending rows when BullMQ is enabled;
  - reconciliation sends due pending rows directly when BullMQ is disabled;
  - two concurrent sweep senders do not send the same row twice (`FOR UPDATE SKIP LOCKED`);
  - reconciliation repairs a missing confirmation row for an order with `paid_at` set;
  - processor skips already-sent rows;
  - outbox survives a missing/failed BullMQ job.
- Jobs:
  - job ID builder returns `expiry-...` / `confirmation-...` and never contains `:`;
  - enqueue failure does not reject or block the payment response;
  - `BACKGROUND_JOBS_ENABLED=false` boots with `NoopOrderJobs`, opens no Redis connection,
    and does not import/construct the BullMQ queue modules;
  - the jobs port exposes job-state inspection and re-add operations used by
    reconciliation;
  - reconciliation still runs when BullMQ is disabled; a paid order produces a simulated
    confirmation email in that mode.
- Refund:
  - only paid orders;
  - full amount recorded;
  - repeated refund is idempotent;
  - refund on unpaid/expired/failed rejected;
  - `availableActions.canRefund` is true only for paid orders.

Use pure pricing functions for the arithmetic tests. Use a test Postgres instance (the
existing docker compose) for placement/transition integration tests; mocking Drizzle
query chains is brittle.

Provision a dedicated test database, apply the Drizzle migrations before the integration
suite, and clean the order tables between tests (or use a per-run schema/database). Do not
rely on the placeholder `DATABASE_URL` in `vitest.config.e2e.ts` for order tests.

### Client

- `api/orders` sends `X-Customer-Email` and handles HTTP errors.
- Order status/date/countdown/currency helpers.
- `buildCreateOrderItems` drops unpriced lines.
- Cart totals use per-line VAT after discounts.
- `CartDialog` disables Place order for a no-op coupon and shows submission errors.
- Orders list renders summaries and empty/error states.
- Detail page renders products, discounts, VAT, totals; shows only available actions;
  payment success/failure and refund flows update the view.
- A still-`awaiting_payment` order with `canPay === false` shows the payment-window-closed
  state and no payment actions.
- Order amounts use the order currency even when the header country differs.
- Order query keys include the email and sign-out clears the order cache.
- Stored identity restores on startup and is cleared on a 401 restore.
- App test: successful place-order clears the cart and navigates to the order.

### E2E

- `server/vitest.config.e2e.ts` sets `BACKGROUND_JOBS_ENABLED=false` and
  `ORDER_RECONCILIATION_ENABLED=false`.
- The app boots without Redis and the existing `/api` and `/api/vat` tests still pass.
- Add a boot test for jobs disabled that asserts no Redis connection is attempted.
- In a separate integration test with a test database, enable reconciliation and assert
  that orders still expire with `BACKGROUND_JOBS_ENABLED=false`, and that paying an order
  produces a simulated confirmation email delivered by the sweep.
- Optionally add a Redis integration test for the expiry and email jobs if a test Redis is
  available.

---

## 10. Suggested implementation order

1. Shared order contract, client tsconfig includes, and compile-time enum guards.
2. Database schema, migration, seed compatibility checks, module exports
   (`CustomersService`, `VatService`), and the product `findByIds` lookup.
3. Pure pricing/validation helpers and their unit tests.
4. Order placement, list, detail, and status services/controllers with tests.
5. `OrderJobs` port and no-op mode, conditional BullMQ module wiring, and the DB
   reconciliation sweep (expiry, confirmation repair) that runs with BullMQ disabled.
6. Outbox insertion, pure email renderer, simulated mailer (transient and permanent
   failures), and direct outbox delivery from the sweep; get the full payment + email
   flow working with `BACKGROUND_JOBS_ENABLED=false`.
7. Payment and refund transitions with tests, then enable BullMQ: expiry worker, email
   worker, job-state inspection, and re-enqueue reconciliation.
8. OpenAPI, environment samples, and README updates.
9. Client API and helper functions with tests.
10. Orders list/detail pages, place-order integration, header link, and UI tests.
11. Run server and client lint/typecheck/tests, then smoke-test the full flow with
    Postgres and Redis running.

---

## 11. Out of scope

- Real authentication or sessions.
- Stock reservation, stock decrement, or oversell prevention under concurrency.
- Coupon consumption, usage limits, or one-time coupons.
- Partial refunds.
- Refund emails.
- Pagination (the list endpoint returns all of the customer's orders; cursor pagination is
  a follow-up, and the README should say so).
- Multi-instance leader election for the reconciliation sweep (the sweep is idempotent and
  batched, but a production deployment should run it in one dedicated worker or take a
  lock).
- Real payment-provider integration.
- Real email delivery.
- Idempotency keys for order placement (double-submit is prevented by the UI, but a
  future API key would make it fully idempotent).
- Maintaining `completedOrdersCount` / `abandonedOrdersCount` (documented as legacy
  demo fields for now).
