import { defineEventHandler } from 'h3'

// Vorübergehend deaktiviert, bis der serverseitige
// URL-Abruf gegen SSRF abgesichert ist.
export default defineEventHandler(() => {
  return { title: null }
})

// import { defineEventHandler, getQuery } from 'h3'

// function isBlockedHostname(hostname: string): boolean {
//   const host = hostname.toLowerCase()
//   if (
//     host === 'localhost'
//     || host === '127.0.0.1'
//     || host === '0.0.0.0'
//     || host === '::1'
//     || host.endsWith('.local')
//   ) {
//     return true
//   }

//   // Block common private IPv4 ranges
//   const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
//   if (ipv4Match) {
//     const a = Number(ipv4Match[1])
//     const b = Number(ipv4Match[2])
//     if (a === 10 || a === 127 || a === 0) return true
//     if (a === 169 && b === 254) return true
//     if (a === 192 && b === 168) return true
//     if (a === 172 && b >= 16 && b <= 31) return true
//   }

//   return false
// }

// function decodeHtmlEntities(text: string): string {
//   return text
//     .replace(/&amp;/gi, '&')
//     .replace(/&lt;/gi, '<')
//     .replace(/&gt;/gi, '>')
//     .replace(/&quot;/gi, '"')
//     .replace(/&#39;|&#x27;|&apos;/gi, '\'')
//     .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
//     .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
// }

// function cleanTitle(raw: string, hostname: string): string | null {
//   let title = decodeHtmlEntities(raw).replace(/\s+/g, ' ').trim()
//   if (!title) return null

//   // Remove generic Google sign-in titles returned for private files
//   if (/^(anmelden|sign in|google drive|google docs|google sheets|google slides)$/i.test(title)) {
//     return null
//   }
//   if (/^google drive\s*[-–—]\s*(access denied|zugriff verweigert)/i.test(title)) {
//     return null
//   }

//   if (hostname.includes('google.com')) {
//     title = title.replace(
//       /\s*[-–—]\s*(Google\s+(Tabellen|Sheets|Dokumente|Docs|Präsentationen|Slides|Drive|Formulare|Forms))$/i,
//       '',
//     ).trim()
//   }

//   return title || null
// }

// function extractTitleFromHtml(html: string): string | null {
//   const ogMatch = html.match(
//     /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i,
//   ) ?? html.match(
//     /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i,
//   )
//   if (ogMatch?.[1]) return ogMatch[1]

//   const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
//   if (titleMatch?.[1]) return titleMatch[1]

//   return null
// }

// export default defineEventHandler(async (event) => {
//   const query = getQuery(event)
//   const rawUrl = typeof query.url === 'string' ? query.url.trim() : ''
//   if (!rawUrl) {
//     return { title: null }
//   }

//   let parsed: URL
//   try {
//     parsed = new URL(rawUrl)
//   }
//   catch {
//     return { title: null }
//   }

//   if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
//     return { title: null }
//   }

//   if (isBlockedHostname(parsed.hostname)) {
//     return { title: null }
//   }

//   try {
//     const response = await fetch(parsed.toString(), {
//       method: 'GET',
//       redirect: 'follow',
//       signal: AbortSignal.timeout(5000),
//       headers: {
//         'User-Agent': 'Mozilla/5.0 (compatible; MaterialTool/1.0)',
//         'Accept': 'text/html,application/xhtml+xml',
//         'Accept-Language': 'de-DE,de;q=0.9,en;q=0.8',
//       },
//     })

//     if (!response.ok) {
//       return { title: null }
//     }

//     const contentType = response.headers.get('content-type') ?? ''
//     if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
//       return { title: null }
//     }

//     // Read only the first chunk containing <head>
//     const reader = response.body?.getReader()
//     if (!reader) {
//       const text = await response.text()
//       const rawTitle = extractTitleFromHtml(text.slice(0, 65536))
//       return { title: rawTitle ? cleanTitle(rawTitle, parsed.hostname) : null }
//     }

//     const decoder = new TextDecoder('utf-8')
//     let html = ''
//     while (html.length < 65536) {
//       const { done, value } = await reader.read()
//       if (done) break
//       html += decoder.decode(value, { stream: true })
//       if (html.includes('</head>')) break
//     }
//     reader.cancel().catch(() => {})

//     const rawTitle = extractTitleFromHtml(html)
//     return { title: rawTitle ? cleanTitle(rawTitle, parsed.hostname) : null }
//   }
//   catch {
//     return { title: null }
//   }
// })
