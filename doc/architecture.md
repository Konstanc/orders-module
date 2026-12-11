# Production architecture

This diagram reflects the application and infrastructure present in the
repository. The production hosting platform, ingress/TLS setup, and scaling
topology are not specified.

```mermaid
flowchart LR
    shopper[Shopper]
    hosting[Static frontend hosting<br/>platform unspecified]
    subgraph app[Application runtime]
        web[React + Vite storefront<br/>catalogue, cart, order views]
        api[NestJS API · /api<br/>customers · products · VAT · orders<br/>pricing, transitions, simulated payments/refunds]
        jobs[Order workers<br/>expiry + confirmation email]
        sweep[Reconciliation sweep<br/>expiry fallback, outbox repair,<br/>job re-enqueue / direct delivery]
        mail[Simulated email sender]
    end
    subgraph infra[Data and queue infrastructure]
        pg[(PostgreSQL<br/>catalogue, customers, coupons,<br/>orders, email outbox)]
        redis[(Redis · optional<br/>BullMQ queues + delayed jobs)]
    end

    shopper -->|loads storefront| hosting
    hosting --> web
    web -->|JSON over HTTP /api| api
    api -->|read/write| pg
    api -->|enqueue expiry and email jobs| redis
    redis -->|jobs| jobs
    jobs -->|load/update orders and outbox| pg
    jobs -->|send confirmation| mail
    sweep -->|periodic checks and repairs| pg
    sweep -->|re-enqueue missing/due jobs| redis
    sweep -->|when BullMQ is disabled| mail
    api -->|API responses| web
```

### Responsibilities and flows

- **Storefront:** React app for browsing products and managing carts/orders; calls
  the API. Its demo customer identity is not authentication.
- **NestJS API:** Serves the REST API, validates order requests, calculates
  server-side prices/VAT, and manages order/payment/refund state. Payment and
  email are simulations; no payment provider or external mail service is
  integrated.
- **PostgreSQL:** Durable source of truth for catalogue, customer/coupon data,
  order state, and the confirmation-email outbox.
- **Redis/BullMQ:** Optional queue for delayed order expiry and email delivery.
  The workers run with the NestJS application; Redis is not required for the
  reconciliation fallback.
- **Reconciliation sweep:** Periodically expires overdue orders, repairs missing
  confirmation outbox rows, and re-enqueues pending jobs—or sends due email
  directly if BullMQ is disabled.

**Deployment note:** Docker Compose in `db/` defines PostgreSQL and Redis for
local use. The repository does not define production hosting, a load balancer,
or a separate worker deployment. NestJS Observe is mentioned in project
guidance but is not registered in the current app, so telemetry export is not
shown as an active flow.
