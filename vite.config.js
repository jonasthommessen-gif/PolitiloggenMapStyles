import { defineConfig } from 'vite'

const politiloggenProxy = {
  target: 'https://api.politiloggen.politiet.no',
  changeOrigin: true,
  rewrite: (p) => p.replace(/^\/(?:api\/politiloggen|politiloggen-api)/, ''),
}

export default defineConfig({
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api/politiloggen': politiloggenProxy,
      '/politiloggen-api': politiloggenProxy,
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api/politiloggen': politiloggenProxy,
      '/politiloggen-api': politiloggenProxy,
    },
  },
})
