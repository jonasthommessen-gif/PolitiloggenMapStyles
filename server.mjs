/**
 * Static + Politiloggen API proxy for preview/production.
 * GET-only proxy with per-IP throttle (socket address only; no X-Forwarded-For trust).
 * Proxies allowlisted /api/politiloggen/* → https://api.politiloggen.politiet.no/*
 * (also keeps /politiloggen-api/* as alias)
 */
import express from 'express'
import { createProxyMiddleware } from 'http-proxy-middleware'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dist = path.join(__dirname, 'dist')
const port = Number(process.env.PORT || 5173)
const UPSTREAM = 'https://api.politiloggen.politiet.no'

const WINDOW_MS = 60_000
const MAX_PER_WINDOW = 40
/** @type {Map<string, { count: number, reset: number }>} */
const buckets = new Map()

const ALLOWED_PATHS = new Set([
  '/categories',
  '/districts',
  '/districts/extended',
  '/messagethreads',
])

/** Prefer socket address only — never trust client-supplied X-Forwarded-For. */
function clientKey(req) {
  return req.socket?.remoteAddress || 'anon'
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

/**
 * Reject SSRF-style paths (//host, absolute URLs) and non-allowlisted endpoints.
 * Mounted under /api/politiloggen or /politiloggen-api — req.url is the remainder.
 */
function guardProxyPath(req, res, next) {
  let p = String(req.url || '/').split('?')[0] || '/'
  p = p.replace(/\/+/g, '/')
  if (!p.startsWith('/')) p = `/${p}`
  if (p.startsWith('//') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(p)) {
    res.status(400).send('Bad Request')
    return
  }
  if (!/^\/[A-Za-z0-9/_-]*$/.test(p) || !ALLOWED_PATHS.has(p)) {
    res.status(404).send('Not Found')
    return
  }
  next()
}

const proxy = createProxyMiddleware({
  target: UPSTREAM,
  changeOrigin: true,
  // Path already stripped by Express mount; leave as-is after guard
  pathRewrite: (p) => p.replace(/\/+/g, '/'),
  on: {
    proxyReq(proxyReq) {
      proxyReq.setHeader('Accept', 'application/json')
    },
    proxyRes(proxyRes) {
      // Never mirror arbitrary upstream Content-Type onto our origin
      proxyRes.headers['content-type'] = 'application/json; charset=utf-8'
      proxyRes.headers['x-content-type-options'] = 'nosniff'
    },
  },
})

const app = express()

app.use('/api/politiloggen', rateLimit, guardProxyPath, proxy)
app.use('/politiloggen-api', rateLimit, guardProxyPath, proxy)

app.use(express.static(dist))
// Express 5 path-to-regexp: named wildcard (not bare `*`)
app.get('/{*path}', (_req, res) => {
  res.sendFile(path.join(dist, 'index.html'))
})

app.listen(port, '0.0.0.0', () => {
  console.log(`Politiloggen app on http://127.0.0.1:${port}`)
})
