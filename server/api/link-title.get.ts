
import { defineEventHandler, getQuery } from 'h3'
import { requireSession } from '../utils/backend'
import { Resolver } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'
import { networkInterfaces } from 'node:os'
import { request as httpRequest } from 'node:http'
import type { IncomingMessage, RequestOptions } from 'node:http'
import { request as httpsRequest } from 'node:https'

const MAX_BYTES = 64 * 1024
const MAX_REDIRECTS = 3
const TIMEOUT_MS = 5000
const MAX_CONCURRENT = 8

let activeRequests = 0

const blockedIPs = new BlockList()

const blockedRanges = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const

for (const [address, prefix] of blockedRanges) {
  blockedIPs.addSubnet(address, prefix, 'ipv4')
}

// Eigene Netzwerkschnittstellen zusätzlich blockieren
for (const interfaces of Object.values(networkInterfaces())) {
  for (const iface of interfaces ?? []) {
    if (isIP(iface.address) === 4) {
      blockedIPs.addAddress(iface.address, 'ipv4')
    }
  }
}

// Eigene Adressen des Servers aus der Konfiguration, Domains samt Subdomains.
function isConfiguredHost(value: string, blockedHosts: string[]): boolean {
  return blockedHosts.some(host => value === host || value.endsWith(`.${host}`))
}

function isPublicIPv4(address: string): boolean {
  return (
    isIP(address) === 4
    && !blockedIPs.check(address, 'ipv4')
  )
}

async function resolveSafeAddress(
  url: URL,
  signal: AbortSignal,
  blockedHosts: string[],
): Promise<string> {
  const hostname = url.hostname.toLowerCase()

  if (
    url.protocol !== 'http:'
    && url.protocol !== 'https:'
  ) {
    throw new Error('Unsupported protocol')
  }

  if (url.username || url.password) {
    throw new Error('Credentials not allowed')
  }

  const allowedPort =
    url.protocol === 'https:' ? '443' : '80'

  if (url.port && url.port !== allowedPort) {
    throw new Error('Port not allowed')
  }

  if (
    isIP(hostname) !== 0
    || hostname.includes(':')
    || !/^[a-z0-9.-]+$/.test(hostname)
    || !hostname.includes('.')
    || hostname.endsWith('.')
    || hostname.endsWith('.localhost')
    || hostname.endsWith('.local')
    || hostname.endsWith('.internal')
    || hostname.endsWith('.lan')
    || hostname.endsWith('.home.arpa')
    || isConfiguredHost(hostname, blockedHosts)
  ) {
    throw new Error('Hostname not allowed')
  }

  signal.throwIfAborted()

  // Ausschließlich IPv4 auflösen.
  const resolver = new Resolver({
    timeout: 2000,
    tries: 1,
  })

  const cancel = () => resolver.cancel()

  signal.addEventListener('abort', cancel, {
    once: true,
  })

  try {
    const addresses = await resolver.resolve4(hostname)

    signal.throwIfAborted()

    const address = addresses[0]

    if (
      !address
      || addresses.some(ip => !isPublicIPv4(ip) || blockedHosts.includes(ip))
    ) {
      throw new Error('Unsafe IP address')
    }

    return address
  }
  finally {
    signal.removeEventListener('abort', cancel)
  }
}

function requestPinned(
  url: URL,
  address: string,
  signal: AbortSignal,
): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const isHttps = url.protocol === 'https:'

    const options: RequestOptions = {
      // Direkte Verbindung zur geprüften IP.
      // Keine erneute DNS-Auflösung.
      hostname: address,
      port: isHttps ? 443 : 80,
      path: url.pathname + url.search,
      method: 'GET',
      agent: false,
      signal,
      maxHeaderSize: 16384,

      headers: {
        Host: url.host,
        'User-Agent':
          'Mozilla/5.0 (compatible; MaterialTool/1.0)',
        Accept:
          'text/html,application/xhtml+xml',
        'Accept-Language':
          'de-DE,de;q=0.9,en;q=0.8',
        'Accept-Encoding': 'identity',
        Connection: 'close',
      },
    }

    const req = isHttps
      ? httpsRequest({
          ...options,

          // Ursprüngliche Domain für TLS/SNI
          // und Zertifikatsprüfung verwenden.
          servername: url.hostname,
          rejectUnauthorized: true,
        }, resolve)
      : httpRequest(options, resolve)

    req.on('error', reject)
    req.end()
  })
}

function decodeHtmlEntities(text: string): string {
  const entities: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
  }

  return text.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (match, entity: string) => {
      const key = entity.toLowerCase()

      if (!key.startsWith('#')) {
        return entities[key] ?? match
      }

      const code = key.startsWith('#x')
        ? parseInt(key.slice(2), 16)
        : parseInt(key.slice(1), 10)

      if (
        !Number.isInteger(code)
        || code <= 0
        || code > 0x10ffff
        || (code >= 0xd800 && code <= 0xdfff)
      ) {
        return match
      }

      return String.fromCodePoint(code)
    },
  )
}

function cleanTitle(
  raw: string,
  hostname: string,
): string | null {
  let title = decodeHtmlEntities(raw)
    .replace(/\s+/g, ' ')
    .trim()

  if (!title) return null

  if (
    /^(anmelden|sign in|google drive|google docs|google sheets|google slides)$/i
      .test(title)
  ) {
    return null
  }

  if (
    /^google drive\s*[-–—]\s*(access denied|zugriff verweigert)/i
      .test(title)
  ) {
    return null
  }

  if (
    hostname === 'google.com'
    || hostname.endsWith('.google.com')
  ) {
    title = title.replace(
      /\s*[-–—]\s*(Google\s+(Tabellen|Sheets|Dokumente|Docs|Präsentationen|Slides|Drive|Formulare|Forms))$/i,
      '',
    ).trim()
  }

  return title.slice(0, 500) || null
}

// Sucht mit festen Positionen statt mit verschachtelten Mustern: Die Seite bestimmt
// ein Fremder, und ein Muster darüber könnte den Server minutenlang beschäftigen.
function extractTitleFromHtml(
  html: string,
): string | null {
  const lower = html.replace(/[A-Z]+/g, text => text.toLowerCase())

  let start = lower.indexOf('<meta')
  while (start !== -1) {
    const end = lower.indexOf('>', start)
    if (end === -1) break

    const tag = html.slice(start, end)
    const content = /\sproperty=["']og:title["']/i.test(tag)
      ? tag.match(/\scontent=["']([^"']+)["']/i)?.[1]
      : undefined

    if (content) return content
    start = lower.indexOf('<meta', end)
  }

  const title = lower.indexOf('<title')
  const open = title === -1 ? -1 : lower.indexOf('>', title)
  const close = open === -1 ? -1 : lower.indexOf('</title>', open)

  return close === -1 ? null : html.slice(open + 1, close)
}

async function fetchTitle(
  rawUrl: string,
  blockedHosts: string[],
): Promise<string | null> {
  let url = new URL(rawUrl)

  const signal = AbortSignal.timeout(TIMEOUT_MS)

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    // Jede Weiterleitung erneut vollständig prüfen.
    const address = await resolveSafeAddress(
      url,
      signal,
      blockedHosts,
    )

    const response = await requestPinned(
      url,
      address,
      signal,
    )

    try {
      const status = response.statusCode ?? 0

      if ([301, 302, 303, 307, 308].includes(status)) {
        const location = response.headers.location

        if (!location || hop === MAX_REDIRECTS) {
          return null
        }

        const nextUrl = new URL(location, url)

        // Kein HTTPS-Downgrade erlauben.
        if (
          url.protocol === 'https:'
          && nextUrl.protocol !== 'https:'
        ) {
          return null
        }

        url = nextUrl
        continue
      }

      if (status < 200 || status >= 300) {
        return null
      }

      const contentType = (
        String(response.headers['content-type'] ?? '')
          .split(';')[0] ?? ''
      ).trim().toLowerCase()

      if (
        contentType !== 'text/html'
        && contentType !== 'application/xhtml+xml'
      ) {
        return null
      }

      const encoding = response.headers['content-encoding']

      if (encoding && encoding !== 'identity') {
        return null
      }

      const chunks: Buffer[] = []
      let totalBytes = 0

      for await (const chunk of response) {
        const buffer = Buffer.isBuffer(chunk)
          ? chunk
          : Buffer.from(chunk)

        const remaining = MAX_BYTES - totalBytes
        const part = buffer.subarray(0, remaining)

        chunks.push(part)
        totalBytes += part.length

        if (totalBytes >= MAX_BYTES) break
      }

      const html = Buffer.concat(chunks).toString('utf8')

      const rawTitle = extractTitleFromHtml(html)

      return rawTitle
        ? cleanTitle(rawTitle, url.hostname)
        : null
    }
    finally {
      response.destroy()
    }
  }

  return null
}

export default defineEventHandler(async (event) => {
  await requireSession(event)

  const query = getQuery(event)

  const rawUrl = typeof query.url === 'string'
    ? query.url.trim()
    : ''

  if (!rawUrl || rawUrl.length > 2048) {
    return { title: null }
  }

  if (activeRequests >= MAX_CONCURRENT) {
    return { title: null }
  }

  activeRequests++

  try {
    const blockedHosts = String(useRuntimeConfig(event).linkTitleBlockedHosts ?? '')
      .split(',')
      .map(host => host.trim().toLowerCase())
      .filter(Boolean)
    const title = await fetchTitle(rawUrl, blockedHosts)

    return { title }
  }
  catch {
    return { title: null }
  }
  finally {
    activeRequests--
  }
})
