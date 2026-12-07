import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/politiloggen-api': {
        target: 'https://api.politiloggen.politiet.no',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/politiloggen-api/, ''),
      },
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/politiloggen-api': {
        target: 'https://api.politiloggen.politiet.no',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/politiloggen-api/, ''),
      },
    },
  },
})
