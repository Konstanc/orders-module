# orders-module

A small NestJS + React demo that places orders against a Postgres catalogue,
calculates prices and VAT on the server, simulates payments and refunds, and
delivers simulated confirmation emails.

## Layout

| Path     | Description                                              |
| -------- | -------------------------------------------------------- |
| `server` | NestJS API (products, VAT, customers, orders)             |
| `client` | React + Vite storefront                                  |
| `db`     | Docker Compose services for Postgres and Redis            |
| `doc`    | Implementation plans and design notes                    |

See [`doc/architecture.md`](doc/architecture.md) for a high-level production
architecture diagram, component responsibilities, and data flows.

## Run locally

Requires Node 20.19+ or 22.12+ and Docker.

```bash
# Postgres + Redis
cd db
docker compose up -d

# Server
cd ../server
npm install
cp .env.sample .env
npm run db:migrate
npm run db:seed
npm run start:dev

# Client (in another terminal)
cd client
npm install
npm run dev
```

The API listens on `http://localhost:3000` and serves routes under `/api`; the
Vite dev server proxies `/api/*` to it. The OpenAPI document is
[`server/openapi.yaml`](server/openapi.yaml); more server details are in
[`server/README.md`](server/README.md) and client details in
[`client/README.md`](client/README.md).

## Orders demo notes

- Order routes identify the customer with the demo-only `X-Customer-Email`
  header. It is **not authentication**: there is no password, token, or session.
- Prices, currency, VAT, and totals are calculated on the server. Clients send
  only product IDs, quantities, the delivery country, and an optional coupon.
- Payment and refund flows are simulated and logged. The default payment window
  is 10 minutes (`ORDER_PAYMENT_TIMEOUT_MINUTES`).
- Expiry and confirmation-email delivery are guaranteed by a database
  reconciliation sweep. Redis/BullMQ is an optimization: with
  `BACKGROUND_JOBS_ENABLED=false` the app runs without Redis and the sweep still
  expires orders and sends due emails directly.
- Emails are simulated and delivered at-least-once. Transient failures stay
  `pending` for the next sweep; only permanent failures become `failed`.
- Stock and coupons are validated at placement but not reserved or consumed.
- Order listing is not paginated yet. The sweep is batched and idempotent, but a
  production deployment should run it in one dedicated worker.
- `completedOrdersCount` and `abandonedOrdersCount` on customers are legacy demo
  seed fields and are not maintained by the orders module.

## Tests

```bash
cd server
npm test           # unit + order integration tests (integration needs ORDERS_TEST_DATABASE_URL)
npm run test:e2e   # boots the app without Postgres or Redis

cd ../client
npm test
```
