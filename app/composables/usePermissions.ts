import { useCurrentUser } from '@/composables/useCurrentUser'

import {
  getAccessRule,
  isProtectedPath,
  type PermissionScope,
} from '@/lib/accessMap'

export function usePermissions() {
  const { user: currentUser, authenticated, activeOrganization } = useCurrentUser()

  // Einzelne Berechtigung überprüfen
  function hasPermission(
    permission: string,
    scope: PermissionScope = 'organization',
  ): boolean {
    if (!authenticated.value) return false

    const permissions = scope === 'platform'
      ? currentUser.value.platformPermissions
      : activeOrganization.value?.permissions

    // Match PermissionService.EnsureGranted in the backend: the wildcard
    // belongs to the first permission segment, not to every permission scope.
    const separator = permission.indexOf('.')
    const wildcard = separator > 0 ? `${permission.slice(0, separator)}.all` : permission
    return permissions?.some(granted => granted === permission || granted === wildcard) ?? false
  }

  // Alle angegebenen Berechtigungen überprüfen
  function hasAllPermissions(
    permissions: string[],
    scope: PermissionScope = 'organization',
  ): boolean {
    return permissions.every(permission =>
      hasPermission(permission, scope),
    )
  }

  // Mindestens eine Berechtigung überprüfen
  function hasAnyPermission(
    permissions: string[],
    scope: PermissionScope = 'organization',
  ): boolean {
    return permissions.some(permission =>
      hasPermission(permission, scope),
    )
  }

  // Zugriff auf eine Route überprüfen
  function canAccessRoute(path: string): boolean {
    if (!authenticated.value) return false
    const rule = getAccessRule(path)

    if (!rule) return !isProtectedPath(path)

    if (rule.anyOfRoutes) return rule.anyOfRoutes.some(canAccessRoute)

    const isPlatformAdmin = currentUser.value.platformRoles.includes('PlatformAdmin')
    if (rule.requiredPlatformRole && !isPlatformAdmin) return false

    // This exception is limited to the organization admin routes of the active
    // organization; it does not grant platform admins blanket access to
    // organization feature data.
    if (rule.allowPlatformAdmin && isPlatformAdmin && activeOrganization.value) {
      return true
    }

    if (rule.scope === 'organization') {
      const organization = activeOrganization.value
      if (!organization) return false
      if (rule.requiresMembership && typeof organization.temporaryAccessSeconds === 'number') return false
      if (rule.requiredOrganizationRole && !organization.roles.includes(rule.requiredOrganizationRole)) {
        return false
      }
    }

    if (rule.mode === 'any') {
      return hasAnyPermission(rule.permissions, rule.scope)
    }

    return hasAllPermissions(rule.permissions, rule.scope)
  }

  return {
    hasPermission,
    hasAllPermissions,
    hasAnyPermission,
    canAccessRoute,
  }
}