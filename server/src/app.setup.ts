import type { INestApplication } from '@nestjs/common';

/**
 * App configuration shared by `main.ts` and the e2e suite, so tests exercise
 * the same routing the real server uses.
 */
export function configureApp(app: INestApplication): void {
  // The client calls `/api/*` in every environment, so the prefix lives here
  // instead of being rewritten away by the dev proxy.
  app.setGlobalPrefix('api');
}
