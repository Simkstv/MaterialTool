import { useCurrentUser } from '@/composables/useCurrentUser'

import {
  getAccessRule,
  isProtectedPath,
  type PermissionScope,
} from '@/lib/accessMap'

export function usePermissions() {
  const { user: currentUser } = useCurrentUser()

  // Einzelne Berechtigung überprüfen
  function hasPermission(
    permission: string,
    scope: PermissionScope = 'organization',
  ): boolean {
    const permissions = scope === 'platform'
      ? currentUser.value?.platformPermissions
      : currentUser.value?.organizationPermissions

    return permissions?.includes(permission) ?? false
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
    const rule = getAccessRule(path)

    if (!rule) return !isProtectedPath(path)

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