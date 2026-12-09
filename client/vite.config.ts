import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  // `.env` files are not copied into `process.env` by Vite, so read the proxy
  // target through `loadEnv` to keep `API_PROXY_TARGET` in `.env` working.
  const env = loadEnv(mode, process.cwd(), '')

  // The server serves every route under `/api`, so the dev proxy only forwards
  // requests and no longer rewrites the path. Override the target when the API
  // does not run on the default port.
  const apiProxyTarget = env.API_PROXY_TARGET ?? 'http://localhost:3000'

  return {
    devtools: {
      // Remove this `apply` property to enable devtools for build as well
      apply: 'serve',
    },
    plugins: [tailwindcss(), react()],
    server: {
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
        },
      },
    },
  }
})
