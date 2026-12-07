/**
 * Static + Politiloggen API proxy for preview/production.
 * GET-only proxy with basic per-IP throttle (addresses review note on open proxy).
 * Proxies /api/politiloggen/* → https://api.politiloggen.politiet.no/*
 * (also keeps /politiloggen-api/* as alias)
 */
import express from 'express'
import { createProxyMiddleware } from 'http-proxy-middleware'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dist = path.join(__dirname, 'dist')
const port = Number(process.env.PORT || 5173)

const WINDOW_MS = 60_000
const MAX_PER_WINDOW = 40
/** @type {Map<string, { count: number, reset: number }>} */
const buckets = new Map()

function clientKey(req) {
  return (
    req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() ||
    req.socket?.remoteAddress ||
    'anon'
  )
}

function rateLimit(req, res, next) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).set('Allow', 'GET, HEAD').send('Method Not Allowed')
    return
  }
  const key = clientKey(req)
  const now = Date.now()
  let b = buckets.get(key)
  if (!b || now > b.reset) {
    b = { count: 0, reset: now + WINDOW_MS }
    buckets.set(key, b)
  }
  b.count += 1
  if (b.count > MAX_PER_WINDOW) {
    res.status(429).set('Retry-After', '60').send('Too Many Requests')
    return
  }
  next()
}

const proxy = createProxyMiddleware({
  target: 'https://api.politiloggen.politiet.no',
  changeOrigin: true,
  pathRewrite: {
    '^/api/politiloggen': '',
    '^/politiloggen-api': '',
  },
  on: {
    proxyReq(proxyReq) {
      proxyReq.setHeader('Accept', 'application/json')
    },
  },
})

const app = express()

app.use('/api/politiloggen', rateLimit, proxy)
app.use('/politiloggen-api', rateLimit, proxy)

app.use(express.static(dist))
// Express 5 path-to-regexp: named wildcard (not bare `*`)
app.get('/{*path}', (_req, res) => {
  res.sendFile(path.join(dist, 'index.html'))
})

app.listen(port, '0.0.0.0', () => {
  console.log(`Politiloggen app on http://127.0.0.1:${port}`)
})
