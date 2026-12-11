<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

Copy `.env.sample` to `.env` (or provide `DATABASE_URL` through the environment) before starting the app.

## API

All routes are served under the `api` prefix, configured once in
`src/app.setup.ts` (`app.setGlobalPrefix('api')`) and shared with the e2e suite.
For example, the product catalogue is `GET http://localhost:3000/api/products`.

### Orders API

All order routes identify the customer with the demo-only header:

```http
X-Customer-Email: frank.herbert@dune.com
```

This is **not authentication**: anyone who knows a seeded email can act as that
customer. There is no password, token, or session. The storefront keeps the
signed-in email in `localStorage` so order pages survive a reload; that is a
convenience for the demo, not a session, and signing out clears it.

| Method | Path                                     | Purpose                                     |
| ------ | ---------------------------------------- | ------------------------------------------- |
| `POST` | `/api/orders`                            | Place an order                              |
| `GET`  | `/api/orders`                            | List the customer's orders, newest first    |
| `GET`  | `/api/orders/:orderId`                   | Full order details                          |
| `GET`  | `/api/orders/:orderId/status`            | Lightweight status check                    |
| `POST` | `/api/orders/:orderId/payments/simulate` | Simulate a payment (`success` or `failure`) |
| `POST` | `/api/orders/:orderId/refunds`           | Request a full refund                       |

Order pricing is calculated on the server from product IDs, quantities, the
delivery country, and an optional coupon code; the client never sends prices.
The payment window is configured by `ORDER_PAYMENT_TIMEOUT_MINUTES` (default
`10`). Placement is not idempotent: retrying `POST /api/orders` can create a
second order.

Stock and coupons are validated when the order is placed, but neither is
reserved or consumed. Stock is not decremented, so concurrent orders can
oversell a product even though each request passed the stock check.

#### Simulated payments and refunds

Payment simulation never contacts a provider. `success` moves an order that is
still awaiting payment to `confirmed` / `paid`, records `paidAt`, and queues a
confirmation email. `failure` keeps the order awaiting payment, marks the
payment `failed`, and lets the customer retry until the deadline. A payment
attempt after the deadline transitions the order to `expired` / `expired` and
returns `409`. Simulating success on an already-paid order is idempotent.

Refunds are full-amount only. Only a `confirmed` / `paid` order can be refunded;
the order becomes `refunded` / `refunded`, `refundAmountMinor` is set to the
order total, and `refundedAt` is recorded. Repeating the refund is idempotent.
Both simulated payments and refunds are logged with the amount.

#### Expiry

Every order stores its deadline in the database. Two mechanisms expire overdue
orders, and both use the same conditional database update so they cannot produce
different outcomes:

- a BullMQ delayed job (`order-expiry`) gives near-exact expiry when Redis is
  available, and
- the database reconciliation sweep is the guaranteed fallback. It expires
  overdue `awaiting_payment` orders in bounded batches with
  `ORDER_RECONCILIATION_BATCH_SIZE` (default `100`).

The delayed job is only an optimization. An early fire re-checks the database
clock and reschedules itself; a missing or lost job is re-added by the sweep.

### Background processing

Expiry and confirmation-email delivery are guaranteed by a database
reconciliation sweep, not by Redis:

- `ORDER_RECONCILIATION_ENABLED` (default `true`) runs the sweep every
  `ORDER_RECONCILIATION_INTERVAL_MS` (default 30s). It expires overdue orders in
  bounded batches, repairs missing confirmation outbox rows for recently paid
  orders, and delivers due emails.
- `BACKGROUND_JOBS_ENABLED` selects between BullMQ jobs and the no-op jobs port.
  Set it to `false` to run without Redis. Expiry and email delivery still work:
  the sweep sends due `order_emails` rows directly through the simulated mailer.
  With BullMQ enabled, the sweep re-enqueues due rows and re-adds missing expiry
  jobs instead of sending them itself.
- `REDIS_URL` is only used when BullMQ is enabled. Producers fail fast when Redis
  is down; outbox rows stay `pending` and are re-enqueued when Redis returns.
  Shutdown is bounded even when Redis is unreachable.

#### Simulated email

Confirmation emails are written to the `order_emails` outbox in the same flow as
the paid transition, then delivered by BullMQ or, when BullMQ is disabled, by
the sweep. A notification-write failure never rolls back a successful payment;
reconciliation repairs a missing outbox row for recently paid orders. The
renderer is a pure function over the order snapshot.

Delivery is simulated and **at-least-once**: a crash after sending but before
marking a row `sent` can produce a duplicate. Transient failures stay `pending`
with a retry time and are retried by the sweep even after BullMQ exhausts its
attempts; only permanent failures become `failed`. A recipient address containing
`permanent-failure` exercises the permanent-failure path without changing
configuration.

### Order configuration

All order settings are optional and fall back to the defaults shown here. See
`.env.sample` for the full list.

| Variable                                   | Default | Purpose                                                    |
| ------------------------------------------ | ------- | ---------------------------------------------------------- |
| `ORDER_PAYMENT_TIMEOUT_MINUTES`            | `10`    | Minutes an order stays payable.                            |
| `BACKGROUND_JOBS_ENABLED`                  | `true`  | Use BullMQ jobs; `false` runs without Redis.               |
| `REDIS_URL`                                | —       | Redis connection for BullMQ.                               |
| `ORDER_RECONCILIATION_ENABLED`             | `true`  | Run the database reconciliation sweep.                     |
| `ORDER_RECONCILIATION_INTERVAL_MS`         | `30000` | Sweep interval.                                            |
| `ORDER_RECONCILIATION_BATCH_SIZE`          | `100`   | Maximum orders expired per batch.                          |
| `ORDER_CONFIRMATION_REPAIR_WINDOW_HOURS`   | `24`    | How far back the sweep repairs missing confirmations.      |
| `ORDER_OUTBOX_BATCH_SIZE`                  | `100`   | Maximum outbox rows handled per sweep.                     |
| `ORDER_EMAIL_MAX_ATTEMPTS`                 | `5`     | BullMQ attempts for a confirmation email.                  |
| `ORDER_EMAIL_BACKOFF_MS`                   | `5000`  | Exponential backoff base for email retries.                |
| `EMAIL_SIMULATION_FAILURE_RATE`            | `0`     | Fraction of simulated transient email failures (`0`–`1`).  |
| `EMAIL_SIMULATION_PERMANENT_FAILURE_RATE`  | `0`     | Fraction of simulated permanent email failures (`0`–`1`).  |

Order listing is not paginated yet. The sweep is idempotent and batched, but a
production deployment should run it in a single dedicated worker (or take a
lock) so multiple API instances do not duplicate the batch work.

## Database

```bash
# generate a migration from the schema
$ npm run db:generate

# apply pending migrations
$ npm run db:migrate

# insert the development seed data (idempotent)
$ npm run db:seed

# open Drizzle Studio
$ npm run db:studio
```

Set `SEED_ON_STARTUP=true` to run the same idempotent seed whenever the app
starts. It is disabled by default.

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

The e2e suite boots the full app without a database: seeding is disabled and
the routes it exercises do not query Postgres, so no test database needs to be
created.

The order-transition integration tests run against a real Postgres database.
They are skipped when `ORDERS_TEST_DATABASE_URL` is not set; point it at the
development database and run the suite:

```bash
$ ORDERS_TEST_DATABASE_URL=postgresql://devuser:devpassword@localhost:5432/fena_db npm test
```

The integration spec applies pending migrations and removes the orders and
customer it creates. On PowerShell, set the variable with
`$env:ORDERS_TEST_DATABASE_URL = 'postgresql://...'` before `npm test`.

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

To add it to this project, run this and approve the code it prints at [observe.nestjs.com/link](https://observe.nestjs.com/link) - signing up for free if you have no account:

```bash
$ npx @nestjs/observe link
```

It installs `@nestjs/observe`, wires it into `AppModule` and `main.ts`, and writes the app key and secret into `.env`, which every `nest start` script (`start`, `start:dev`, `start:debug`) then loads. In production, set `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment instead.

Or do it by hand:

```bash
$ npm install @nestjs/observe
```

Then follow the [setup guide](https://docs.nestjs.com/observability/sdk) - it takes a single import and an app key.

The free plan needs no payment details and covers 300,000 events a month. You can also browse the [live demo](https://www.observe-demo.nestjs.com/dashboard) first - the whole dashboard over a busy service's data, with nothing to install.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
