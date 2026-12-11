# orders-module

A small NestJS + React demo.

## Project content

`server` - NestJS backend.

`client` - React frontend.

`db` - Docker with Postgres and Redis.

`doc` - additional info.

## Run locally

Requires Node 20.19+ or 22.12+ and Docker.

```bash
# Postgres + Redis
cd db
docker compose up -d

# Server with default .env.sample config
cd ../server
npm install
cp .env.sample .env
npm run start:dev

# Client (in another terminal)
cd client
npm install
npm run dev

# If your server .env does not set SEED_ON_STARTUP=true,
# run the migration and seed once from server/:
#   npm run db:migrate
#   npm run db:seed
```

The DB is seeded with some products and 2 users from different countries:

arthur.clarke@rama.com

frank.herbert@dune.com

Frank Herbert has discount coupons available: `FURNITURE20`, `ALL25` and `ELECTRONICS30` (the last one expired and won't work).

## Architecture Diagram

See [`doc/architecture.md`](doc/architecture.md) for a high-level production
architecture diagram, component responsibilities, and data flows.

Server details are in [`server/README.md`](server/README.md) and client details are in [`client/README.md`](client/README.md).

## Implementation notes

- Choosing PostgreSQL because why not, differences with other DBs are negligible in this case, and I believe a relational DB will work here.
- To be sure DB is set up as expected let's put it in docker.
- We'll use a framework as we do not want to reimplement everything ourselves. In a real project I would use same framework as other modules so anyone in the team will be familiar with every module unless we need something peculiar for this part. So here let it be NestJS and Drizzle for ORM.
- We are tight in time for the assessment task so no deep tuning is done. Defaults and "good enough" often is used to implement the first version in time. For example, AI-coded docker setup was used with little to no tuning. This should be carefully reviewed or hand-made in production.
- Not sure if the Orders module should use a separate DB from the existing one with customers and products for storing its data. I'll use the same DB for simplicity.
- Automated tests were added on each step to test the important flow paths both for frontend and backend.
- Background jobs and processing emails may need additional refactoring.
- Expiry and confirmation email implemented via database reconciliation sweep.
- Redis/BullMQ added for optional optimization: set `BACKGROUND_JOBS_ENABLED=false` to run without Redis, the sweep still expires orders and sends due emails directly.
- `completedOrdersCount` and `abandonedOrdersCount` on customers are not updated. We have this info in other DB table. Consider deprecating these fields.

## Implementation limitations

- No real auth implemented, just a header with email.
- UI should be much more refined in production code.
- npm audit shows vulnerabilities, must be checked before production.
- Hardcoding VAT values on the server for now. Should be managed somehow.
- For larger product counts we may need to add pagination or infinite scroll for products list. Leaving this out of the scope of this implementation.
- No pagination for orders list.
- The chosen architecture is "good enough" for any reasonable increase in workload. For much larger workloads more optimizations may be introduced, profiling will show narrow places in the code if any. Or maybe even switching the framework or entire stack will be needed. For now looks like this is a regional (two countries) and relatively small (only two categories so far) shop.
- Not changing the `inStock` count of a product after an order is placed. I believe product delivery/management should handle this.
- Email confirmation is simulated, no real emails are sent.
- Payment is simulated in a very simple way.
- No production build created. Running in dev mode for now.

## Business assumptions

- Showing only products with price and in stock or allowed to sell out of stock.
- Showing discount field only if there are active coupons for the customer.
- Only one discount coupon can be applied.
- Decided not to set discount coupons `expired` when they are consumed. Will be added later if needed.
- Assuming products without prices are unavailable and not shown.
- Assuming products with price only for one country is available only for customers for that country.
- Decided to allow to change country in the UI. This affects both the products list and the shopping cart. Prices are recomputed in the shopping cart, unavailable products are marked as the one unavailable.

## AI use

- AI was used to add code in small steps with manual review describing each step in detail. Like what every API point should look like and do, what small changes should be done to UI and like so.
- For each small step AI is used for additional code review.
- For larger chunks of work Implementation Plans were created before working with AI.

## Tests

```bash
cd server
npm test           # unit + order integration tests (integration needs ORDERS_TEST_DATABASE_URL)
npm run test:e2e   # boots the app without Postgres or Redis

cd ../client
npm test
```
