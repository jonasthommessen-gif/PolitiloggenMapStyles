/**
 * Serverless-style proxy for Cursor/Vercel-like hosts.
 * Forwards GET /api/politiloggen/<allowlisted> → https://api.politiloggen.politiet.no/<path>
 * GET only + simple in-memory throttle (best-effort per isolate).
 * SSRF-hardened: fixed upstream host, allowlisted paths, no X-Forwarded-For trust.
 */

const UPSTREAM_ORIGIN = 'https://api.politiloggen.politiet.no'
const WINDOW_MS = 60_000
const MAX_PER_WINDOW = 40

/** Exact path prefixes allowed on the Politiloggen API (no open relay). */
const ALLOWED_PATHS = new Set([
  '/categories',
  '/districts',
  '/districts/extended',
  '/messagethreads',
])

/** @type {Map<string, { count: number, reset: number }>} */
const buckets = globalThis.__politiloggenBuckets || (globalThis.__politiloggenBuckets = new Map())

/** Prefer socket address only — never trust client-supplied X-Forwarded-For. */
function clientKey(req) {
  return req.socket?.remoteAddress || req.connection?.remoteAddress || 'anon'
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

/**
 * Strip mount prefix and normalize to a single absolute path under UPSTREAM_ORIGIN.
 * Rejects protocol-relative (`//`), absolute URLs, and anything outside the allowlist.
 * @param {string} pathname
 * @returns {string | null}
 */
function safeUpstreamPath(pathname) {
  let p = String(pathname || '')
  if (p.startsWith('/api/politiloggen')) {
    p = p.slice('/api/politiloggen'.length)
  }
  // Collapse accidental empty segments that would become "//"
  p = p.replace(/\/+/g, '/')
  if (!p.startsWith('/')) p = `/${p}`
  if (p === '/') return null
  // Reject any remaining protocol-relative or scheme form
  if (p.startsWith('//') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(p)) return null
  // Only unreserved path chars
  if (!/^\/[A-Za-z0-9/_-]*$/.test(p)) return null
  if (!ALLOWED_PATHS.has(p)) return null
  return p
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
  const safePath = safeUpstreamPath(url.pathname)
  if (!safePath) {
    res.statusCode = 404
    res.end('Not Found')
    return
  }

  const target = new URL(safePath, UPSTREAM_ORIGIN)
  target.search = url.search
  // Belt-and-suspenders: host must stay on the fixed upstream
  if (target.origin !== UPSTREAM_ORIGIN) {
    res.statusCode = 400
    res.end('Bad Request')
    return
  }

  try {
    const upstream = await fetch(target, {
      method: 'GET',
      redirect: 'error',
      headers: { Accept: 'application/json' },
    })
    const body = await upstream.arrayBuffer()
    res.statusCode = upstream.status
    // Always JSON under our origin — never mirror arbitrary upstream Content-Type
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'public, max-age=10')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (req.method === 'HEAD') {
      res.end()
      return
    }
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
