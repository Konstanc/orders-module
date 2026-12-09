import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

// Reuse the Vite config (plugins, aliases, ...) so tests cannot drift from the
// real build setup. Both configs are callbacks, so resolve the Vite one first.
export default defineConfig((env) =>
  mergeConfig(
    viteConfig(env),
    defineConfig({
      test: {
        environment: 'jsdom',
        setupFiles: './src/test/setup.ts',
        restoreMocks: true,
      },
    }),
  ),
)
