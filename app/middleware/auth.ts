// Hinweis: Veraltet — globale Auth- & Berechtigungsprüfung läuft bereits über `access.global.ts`.
// Nicht in `auth.global.ts` umbenennen, da sonst doppelte `/api/auth/me`-Aufrufe entstehen.
export default defineNuxtRouteMiddleware(async (to) => {
  const publicRoutes = [
    '/auth/login',
    '/auth/signup',
    '/auth/reset-password',
    '/api/auth/2fa/verify',
    '/rechtliches/datenschutz',
    '/rechtliches/nutzungsbedingungen',
  ]

  const isPublicRoute = publicRoutes.includes(to.path)

  if (isPublicRoute && to.path !== '/auth/login') {
    return
  }

  const requestFetch = useRequestFetch()

  let authenticated = false

  try {
    const response = await requestFetch<{
      authenticated: boolean
    }>('/api/auth/me')

    authenticated = response.authenticated === true
  } catch {
    authenticated = false
  }

  // Nicht angemeldet
  if (!authenticated && !isPublicRoute) {
    return navigateTo('/auth/login')
  }

  // Bereits angemeldet
  if (authenticated && to.path === '/auth/login') {
    return navigateTo('/dashboard')
  }
})