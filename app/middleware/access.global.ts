import { ACTION_JOIN_PATH, readPendingActionJoin } from '@/lib/actionJoinLink'
import { platformOrganizationPath, platformOrganizationsPath } from '@/lib/administrationTabs'
import { getAccessRule, getModulePath, isProtectedPath } from '@/lib/accessMap'
import { HOME_ROUTE, isHomeRoute, resolveHomePath } from '@/lib/homePath'
import {
  PASSWORD_CONFIRMATION_PATH,
  passwordConfirmationTarget,
  requiresPasswordConfirmation,
} from '@/lib/passwordConfirmation'

export default defineNuxtRouteMiddleware(async (to, from) => {
  const {
    fetchUser,
    frontendOnly,
    activeOrganization,
  } = useCurrentUser()

  const {
    canAccessRoute,
  } = usePermissions()

  const { isNavigationEnabled } = useOrganizationModules()

  const canOpen = (path: string) =>
    canAccessRoute(path) && isNavigationEnabled(getModulePath(path))

  const publicRoutes = [
    '/auth/login',
    '/auth/2fa',
    '/auth/signup',
    '/auth/signup-organization',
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

  // Nicht angemeldet. Die Beitrittsseite merkt sich erst ihren Link und leitet dann selbst weiter.
  if (!authenticated && !isPublicRoute && to.path !== ACTION_JOIN_PATH) {
    return navigateTo('/auth/login')
  }

  // Bereits angemeldet
  if (authenticated && to.path === '/auth/login') {
    return navigateTo(HOME_ROUTE)
  }

  // Startseite des Kontos; nach dem Login zuerst zurück zum geöffneten Beitrittslink
  if (authenticated && isHomeRoute(to.path)) {
    if (from.path.startsWith('/auth/') && readPendingActionJoin()) {
      return navigateTo(ACTION_JOIN_PATH, { replace: true })
    }
    return navigateTo(resolveHomePath(canOpen))
  }

  // Frühere Adresse für Mitglieder anderer Organisationen; ohne Zugriff auf die Tool-Verwaltung zählt nur die gewählte.
  if (to.path === '/admin' && typeof to.query.organizationId === 'string') {
    const target = platformOrganizationPath(to.query.organizationId)
    if (canOpen(target)) return navigateTo(`${target}?tab=mitglieder`, { replace: true })
  }

  // Ohne gewählte Organisation, zum Beispiel nach abgelaufenem temporärem Zugriff: statt einer
  // Fehlerseite dorthin, wo Tool-Admins ihn neu starten.
  if (authenticated && activeOrganization && !activeOrganization.value
    && getAccessRule(to.path)?.scope === 'organization' && canOpen('/toolverwaltung/StammAdministration')) {
    return navigateTo(platformOrganizationsPath, { replace: true })
  }

  // Berechtigungen überprüfen
  if (
    authenticated &&
    isProtectedPath(to.path) &&
    !canOpen(to.path)
  ) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Zugriff verweigert',
    })
  }

  // Verwaltungsbereiche erst nach erneuter Passworteingabe öffnen.
  // Die Demo ohne Backend kennt kein Passwort.
  const confirmed = frontendOnly || usePasswordConfirmationState().value.seconds > 0

  if (requiresPasswordConfirmation(to.path) && !confirmed) {
    return navigateTo(
      { path: PASSWORD_CONFIRMATION_PATH, query: { weiter: to.fullPath } },
      { replace: true },
    )
  }

  if (to.path === PASSWORD_CONFIRMATION_PATH && confirmed) {
    return navigateTo(passwordConfirmationTarget(to.query.weiter), { replace: true })
  }
})