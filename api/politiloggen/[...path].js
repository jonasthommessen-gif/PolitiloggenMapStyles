/**
 * Serverless-style proxy for Cursor/Vercel-like hosts.
 * Forwards GET /api/politiloggen/* → https://api.politiloggen.politiet.no/*
 * GET only + simple in-memory throttle (best-effort per isolate).
 */

const UPSTREAM = 'https://api.politiloggen.politiet.no'
const WINDOW_MS = 60_000
const MAX_PER_WINDOW = 40

/** @type {Map<string, { count: number, reset: number }>} */
const buckets = globalThis.__politiloggenBuckets || (globalThis.__politiloggenBuckets = new Map())

function clientKey(req) {
  return (
    req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() ||
    req.socket?.remoteAddress ||
    'anon'
  )
}

function allow(key) {
  const now = Date.now()
  let b = buckets.get(key)
  if (!b || now > b.reset) {
    b = { count: 0, reset: now + WINDOW_MS }
    buckets.set(key, b)
  }
  b.count += 1
  return b.count <= MAX_PER_WINDOW
}

async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405
    res.setHeader('Allow', 'GET, HEAD')
    res.end('Method Not Allowed')
    return
  }

  if (!allow(clientKey(req))) {
    res.statusCode = 429
    res.setHeader('Retry-After', '60')
    res.end('Too Many Requests')
    return
  }

  const url = new URL(req.url || '/', 'http://localhost')
  // /api/politiloggen/messagethreads → /messagethreads
  const path = url.pathname.replace(/^\/api\/politiloggen/, '') || '/'
  const target = new URL(path + url.search, UPSTREAM)

  try {
    const upstream = await fetch(target, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })
    const body = await upstream.arrayBuffer()
    res.statusCode = upstream.status
    const ct = upstream.headers.get('content-type')
    if (ct) res.setHeader('Content-Type', ct)
    res.setHeader('Cache-Control', 'public, max-age=10')
    res.end(Buffer.from(body))
  } catch (err) {
    console.error('[politiloggen proxy]', err)
    res.statusCode = 502
    res.end('Bad Gateway')
  }
}

export default handler
// CommonJS hosts
if (typeof module !== 'undefined') module.exports = handler
