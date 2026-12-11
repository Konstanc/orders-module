import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    env: {
      // The e2e suite boots the full AppModule but only exercises routes that
      // do not touch Postgres. Seeding is disabled here, and the pg pool is
      // lazy, so this placeholder connection string is never dialled. Set
      // DATABASE_URL to point the suite at a real test database when needed.
      // No test database has to exist for `npm run test:e2e`.
      DATABASE_URL:
        process.env.DATABASE_URL ??
        'postgresql://unused:unused@localhost:5432/unused',
      SEED_ON_STARTUP: 'false',
      // Boot without Redis or a reconciliation timer. Integration tests that
      // exercise the sweep instantiate it directly with a real test database.
      BACKGROUND_JOBS_ENABLED: 'false',
      ORDER_RECONCILIATION_ENABLED: 'false',
    },
  },
});
