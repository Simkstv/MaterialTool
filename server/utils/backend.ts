import { createError, getRequestHeader, type H3Event } from 'h3'

export function backendTarget(event: H3Event): string {
  const config = useRuntimeConfig(event)
  return String(config.apiProxyTarget || 'http://127.0.0.1:5000').replace(/\/+$/, '')
}

/** Für Nuxt-eigene API-Routen, die nicht über das Backend laufen. */
export async function requireSession(event: H3Event): Promise<void> {
  // Die Demo ohne Backend kennt keine Anmeldung.
  if (useRuntimeConfig(event).public.frontendOnly) return

  const cookie = getRequestHeader(event, 'cookie')
  let authenticated = false

  if (cookie) {
    try {
      const session = await $fetch<{ authenticated?: boolean }>(`${backendTarget(event)}/api/auth/me`, {
        headers: { cookie },
        retry: 0,
        timeout: 5000,
      })
      authenticated = session?.authenticated === true
    }
    catch {
      throw createError({
        statusCode: 503,
        message: 'Die Anmeldung konnte nicht geprüft werden. Bitte versuche es erneut.',
      })
    }
  }

  if (!authenticated) {
    throw createError({ statusCode: 401, message: 'Bitte melde dich an.' })
  }
}
