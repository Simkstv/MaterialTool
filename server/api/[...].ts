import { createError, defineEventHandler, getRequestHeader, proxyRequest } from 'h3'

/**
 * Catch-all proxy for backend API requests (`/api/**`).
 * Specific Nuxt server routes (e.g. `server/api/link-title.get.ts`) take
 * precedence and are NOT proxied to the ASP.NET Core backend.
 */
export default defineEventHandler((event) => {
  const config = useRuntimeConfig(event)

  if (config.public.frontendOnly) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Backend-Proxy ist im Frontend-Only-Modus deaktiviert.',
    })
  }

  const target = String(config.apiProxyTarget || 'http://127.0.0.1:5000').replace(/\/+$/, '')

  // Kette um den direkten Absender ergänzen, damit das Backend je Client begrenzen kann.
  const forwardedFor = [
    getRequestHeader(event, 'x-forwarded-for'),
    event.node.req.socket.remoteAddress,
  ].filter(Boolean).join(', ')

  return proxyRequest(event, `${target}${event.path}`, {
    headers: { 'x-forwarded-for': forwardedFor },
  })
})
