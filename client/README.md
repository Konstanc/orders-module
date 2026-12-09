# Orders module — client

React 19 + TypeScript + Vite single-page app that lists the product catalogue.
Filtering (category) and sorting are driven by URL query parameters
(`/products?category=furniture&sort=price-asc`).

## Getting started

Requires Node 20.19+ or 22.12+ (Vite 8) and the Nest API running (default:
`http://localhost:3000`, serving routes under `/api`).

```sh
npm install
npm run dev
```

The dev server proxies `/api/*` to the API. Point it somewhere else with
`API_PROXY_TARGET` (see `.env.example`).

## Scripts

| Script              | Description                                              |
| ------------------- | -------------------------------------------------------- |
| `npm run dev`       | Vite dev server with HMR and the `/api` proxy             |
| `npm run build`     | Type-check the app (`tsc -b`) and build `dist/`           |
| `npm run preview`   | Serve the production build locally (no `/api` proxy)      |
| `npm run lint`      | ESLint                                                    |
| `npm run typecheck` | Type-check the app and tooling configs                    |
| `npm test`          | Type-check the tests, then run Vitest once                |
| `npm run test:watch` | Vitest in watch mode                                    |

## Environment variables

- `VITE_API_URL` — API base URL. Defaults to `/api`.
- `API_PROXY_TARGET` — dev-only proxy target. Defaults to `http://localhost:3000`.
  It is read by `vite.config.ts` through `loadEnv`, so it works from `.env` as
  well as from the shell.

## API contract

The response types (`Product`, `ProductPrices`, `Category`) are defined once in
`../server/src/products/product.contract.ts` and imported type-only by
`src/api/products.ts`, so the client and server cannot drift. The file has no
runtime dependencies and is erased at build time; the server's database enum is
compile-time checked against the contract in `server/src/db/schema.ts`.

Out-of-stock behaviour: the catalogue requests `availableOnly=true` (the API
default), so only products that can currently be sold are shown.

This relies on the client and server living in the same repository and being
built together: the contract file is read from `../server`, so building
`client/` in isolation (for example with a Docker build context limited to
`client/`) will fail.

## Deployment

`npm run build` produces a static `dist/`. When hosting it:

- Rewrite unknown paths to `/index.html` (SPA fallback) so deep links such as
  `/products` work.
- Proxy `/api/*` to the Nest server, which applies the `api` global prefix
  itself, or set `VITE_API_URL` to an absolute URL and enable CORS on the API.
