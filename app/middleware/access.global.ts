import { isProtectedPath } from '@/lib/accessMap'

export default defineNuxtRouteMiddleware(async (to) => {
  const {
    fetchUser,
  } = useCurrentUser()

  const {
    canAccessRoute,
  } = usePermissions()

  const { isNavigationEnabled } = useOrganizationModules()

  const publicRoutes = [
    '/auth/login',
    '/auth/2fa',
    '/auth/signup',
    '/auth/reset-password',
    '/auth/confirm-email',
    '/rechtliches/datenschutz',
    '/rechtliches/nutzungsbedingungen',
    '/rechtliches/impressum',
  ]

  const isPublicRoute = publicRoutes.includes(to.path)

  if (isPublicRoute && to.path !== '/auth/login') {
    return
  }

  // Authentifizierung überprüfen
  let authenticated = false

  try {
    authenticated = await fetchUser()
  } catch (error) {
    console.error('[AUTH] Fehler:', error)

    throw createError({
      statusCode: 503,
      statusMessage: 'Authentifizierungsdienst nicht verfügbar',
    })
  }

  // Nicht angemeldet
  if (!authenticated && !isPublicRoute) {
    return navigateTo('/auth/login')
  }

  // Bereits angemeldet
  if (authenticated && to.path === '/auth/login') {
    return navigateTo('/dashboard')
  }

  // Berechtigungen überprüfen
  if (
    authenticated &&
    isProtectedPath(to.path) &&
    (!canAccessRoute(to.path) || !isNavigationEnabled(to.path))
  ) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Zugriff verweigert',
    })
  }
})