export type PermissionScope = 'platform' | 'organization'

export interface AccessRule {
  scope: PermissionScope
  permissions: string[]
  mode?: 'all' | 'any'
}

export const accessMap: Partial<Record<string, AccessRule>> = {
  // Tool-Verwaltung

  '/toolverwaltung': {
    scope: 'platform',
    permissions: [
      'Platform.settings.view',
      'Organization.view',
      'Platform.users.view',
    ],
    mode: 'any',
  },

  '/toolverwaltung/tooladministration': {
    scope: 'platform',
    permissions: ['Platform.settings.view'],
  },

  '/toolverwaltung/stammadministration': {
    scope: 'platform',
    permissions: ['Organization.view'],
  },

  '/toolverwaltung/useradministration': {
    scope: 'platform',
    permissions: ['Platform.users.view'],
  },
}

function normalizePath(path: string): string {
  return path
    .replace(/\/+$/, '')
    .toLowerCase() || '/'
}

export function getAccessRule(path: string) {
  return accessMap[normalizePath(path)]
}

export function isProtectedPath(path: string): boolean {
  const normalizedPath = normalizePath(path)

  return (
    !!getAccessRule(normalizedPath) ||
    normalizedPath === '/toolverwaltung' ||
    normalizedPath.startsWith('/toolverwaltung/')
  )
}