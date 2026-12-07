/**
 * Static + Politiloggen API proxy for preview/production.
 * Proxies /politiloggen-api/* → https://api.politiloggen.politiet.no/*
 * because the official API does not emit CORS headers for browsers.
 */
import express from 'express'
import { createProxyMiddleware } from 'http-proxy-middleware'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dist = path.join(__dirname, 'dist')
const port = Number(process.env.PORT || 5173)

const app = express()

app.use(
  '/politiloggen-api',
  createProxyMiddleware({
    target: 'https://api.politiloggen.politiet.no',
    changeOrigin: true,
    pathRewrite: { '^/politiloggen-api': '' },
    on: {
      proxyReq(proxyReq) {
        proxyReq.setHeader('Accept', 'application/json')
      },
    },
  }),
)

app.use(express.static(dist))
// Express 5 path-to-regexp: named wildcard (not bare `*`)
app.get('/{*path}', (_req, res) => {
  res.sendFile(path.join(dist, 'index.html'))
})

app.listen(port, '0.0.0.0', () => {
  console.log(`Politiloggen app on http://127.0.0.1:${port}`)
})
