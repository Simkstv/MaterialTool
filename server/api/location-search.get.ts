import { createError, defineEventHandler, getQuery } from 'h3'
import { requireSession } from '../utils/backend'

const PHOTON_ENDPOINT = 'https://photon.komoot.io/api/'
const MIN_QUERY_LENGTH = 2
const MAX_QUERY_LENGTH = 200
const RESULT_LIMIT = 5
const TIMEOUT_MS = 6000
const CACHE_TTL_MS = 5 * 60 * 1000
const MAX_CACHE_ENTRIES = 100
const USER_AGENT = 'MaterialTool/1.0 (VatiPlani)'

interface PhotonResponse {
  features: unknown[]
}

interface CacheEntry {
  expiresAt: number
  data: PhotonResponse
}

const cache = new Map<string, CacheEntry>()

function getCached(key: string): PhotonResponse | null {
  const entry = cache.get(key)
  if (!entry) return null

  if (entry.expiresAt <= Date.now()) {
    cache.delete(key)
    return null
  }

  // Refresh insertion order for lightweight LRU eviction
  cache.delete(key)
  cache.set(key, entry)
  return entry.data
}

function setCached(key: string, data: PhotonResponse) {
  const now = Date.now()

  if (cache.size >= MAX_CACHE_ENTRIES) {
    for (const [entryKey, entry] of cache) {
      if (entry.expiresAt <= now) {
        cache.delete(entryKey)
      }
    }
  }

  while (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value
    if (oldestKey === undefined) break
    cache.delete(oldestKey)
  }

  cache.set(key, {
    expiresAt: now + CACHE_TTL_MS,
    data,
  })
}

export default defineEventHandler(async (event) => {
  await requireSession(event)

  const query = getQuery(event)
  const rawQuery = typeof query.q === 'string' ? query.q : ''
  const trimmed = rawQuery.trim()

  if (trimmed.length < MIN_QUERY_LENGTH) {
    return { features: [] }
  }

  if (trimmed.length > MAX_QUERY_LENGTH) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Suchbegriff ist zu lang',
      message: `Suchbegriff ist zu lang (maximal ${MAX_QUERY_LENGTH} Zeichen).`,
    })
  }

  const cacheKey = trimmed.toLowerCase()
  const cached = getCached(cacheKey)
  if (cached) {
    return cached
  }

  const upstreamUrl = new URL(PHOTON_ENDPOINT)
  upstreamUrl.searchParams.set('q', trimmed)
  upstreamUrl.searchParams.set('lang', 'de')
  upstreamUrl.searchParams.set('limit', String(RESULT_LIMIT))

  try {
    const response = await fetch(upstreamUrl, {
      method: 'GET',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })

    if (!response.ok) {
      throw createError({
        statusCode: 502,
        statusMessage: 'Ortssuche fehlgeschlagen',
        message: 'Die Ortssuche konnte nicht abgerufen werden.',
      })
    }

    const payload = await response.json() as { features?: unknown }
    const data: PhotonResponse = {
      features: Array.isArray(payload?.features) ? payload.features : [],
    }

    setCached(cacheKey, data)
    return data
  }
  catch (err) {
    if (err && typeof err === 'object' && 'statusCode' in err && err.statusCode === 502) {
      throw err
    }

    const isTimeout = err && typeof err === 'object' && 'name' in err
      && (err.name === 'TimeoutError' || err.name === 'AbortError')

    throw createError({
      statusCode: 502,
      statusMessage: isTimeout ? 'Zeitueberschreitung bei der Ortssuche' : 'Ortssuche nicht erreichbar',
      message: isTimeout
        ? 'Die Ortssuche hat zu lange gedauert. Bitte versuche es erneut.'
        : 'Die Ortssuche ist derzeit nicht erreichbar.',
    })
  }
})
