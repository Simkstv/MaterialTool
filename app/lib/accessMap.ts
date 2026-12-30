import type { Component } from 'vue'

import {
  LayoutGrid,
  Shield,
  Users,
} from '@lucide/vue'

export type PermissionScope = 'platform' | 'organization'

export interface AccessRule {
  scope: PermissionScope
  permissions: string[]
  mode?: 'all' | 'any'
  requiredOrganizationRole?: 'OrganizationAdmin'
  allowPlatformAdmin?: boolean
}

export interface NavigationMeta {
  title: string
  group: string
  icon: Component
}

export type AccessMapEntry = {
  navigation?: NavigationMeta
} & (
  AccessRule | {
    scope?: never
    permissions?: never
    mode?: never
  }
)

// The organization user-management API authorizes the actual system admin
// role, not just User.view. Platform admins can manage organizations globally.
const organizationAdminRule: AccessRule = {
  scope: 'organization',
  permissions: [],
  requiredOrganizationRole: 'OrganizationAdmin',
  allowPlatformAdmin: true,
}

// The current schema has no Action.* permissions. Until the actions API and
// its permission model exist, action routes require active membership only.
const actionMembershipRule: AccessRule = {
  scope: 'organization',
  permissions: [],
}

export const accessMap: Partial<Record<string, AccessMapEntry>> = {

  // Übersicht

  '/dashboard': {
    navigation: {
      title: 'Übersicht',
      group: 'Allgemein',
      icon: LayoutGrid,
    },
  },

  // Organization-scoped feature routes.
  '/actions': actionMembershipRule,
  '/cookbook': { scope: 'organization', permissions: ['Cookbook.view'] },
  '/material': { scope: 'organization', permissions: ['Material.view'] },
  '/material/gruppen': { scope: 'organization', permissions: ['Material.view'] },
  '/scanner': { scope: 'organization', permissions: ['Material.view', 'QRCode.scan'] },
  '/damages': { scope: 'organization', permissions: ['Damage.view'] },
  '/inventur': { scope: 'organization', permissions: ['Inventory.view'] },
  '/stammdata': {
    scope: 'organization', permissions: ['MasterData.view'],
    navigation: { title: 'Stammdaten', group: 'Verwaltung', icon: LayoutGrid },
  },

  '/admin': {
    ...organizationAdminRule,
    navigation: {
      title: 'Stammesverwaltung',
      group: 'Verwaltung',
      icon: Users,
    },
  },
  '/admin/OrganisationsManagement': organizationAdminRule,
  '/admin/UserManagement': organizationAdminRule,
  '/admin/Roles': organizationAdminRule,
  '/admin/AuditLog': {
    scope: 'organization', permissions: ['AuditLog.view'],
    navigation: { title: 'Änderungsprotokoll', group: 'Verwaltung', icon: Shield },
  },

  // Tool-Verwaltung (in der Sidebar als ein Eintrag zusammengefasst)

  '/toolverwaltung': {
    scope: 'platform',
    permissions: [
      'Platform.settings.view',
      'Organization.view',
      'Platform.users.view',
      'Platform.auditLog.view',
    ],
    mode: 'any',
    navigation: {
      title: 'Administration',
      group: 'Verwaltung',
      icon: Shield,
    },
  },

  '/toolverwaltung/AuditLog': { scope: 'platform', permissions: ['Platform.auditLog.view'] },

  '/toolverwaltung/ToolAdministration': {
    scope: 'platform',
    permissions: ['Platform.settings.view'],
  },

  '/toolverwaltung/ContentAdministration': {
    scope: 'platform',
    permissions: ['Platform.settings.view'],
  },

  '/toolverwaltung/StammAdministration': {
    scope: 'platform',
    permissions: ['Organization.view'],
  },

  '/toolverwaltung/UserAdministration': {
    scope: 'platform',
    permissions: ['Platform.users.view'],
  },
}

function normalizePath(path: string): string {
  return path
    .replace(/\/+$/, '')
    .toLowerCase() || '/'
}

const normalizedAccessMap = new Map(
  Object.entries(accessMap).map(([path, entry]) => [
    normalizePath(path),
    entry,
  ] as const),
)

// Dynamic routes must use the same permission policy as their parent feature.
// A print route additionally requires the dedicated Cookbook.print permission.
const dynamicAccessRules: { pattern: RegExp; rule: AccessRule }[] = [
  { pattern: /^\/actions\/[^/]+$/, rule: actionMembershipRule },
  {
    pattern: /^\/cookbook\/[^/]+\/print$/,
    rule: { scope: 'organization', permissions: ['Cookbook.view', 'Cookbook.print'] },
  },
]

export function getAccessRule(path: string): AccessRule | undefined {
  const normalizedPath = normalizePath(path)
  const entry = normalizedAccessMap.get(normalizedPath)
  if (entry?.scope) return entry
  return dynamicAccessRules.find(item => item.pattern.test(normalizedPath))?.rule
}

// Unregistered routes below these roots are denied rather than accidentally
// becoming public to every signed-in user when a new page is introduced.
const protectedRoots = [
  '/actions', '/cookbook', '/material', '/scanner', '/damages',
  '/inventur', '/stammdata', '/admin', '/toolverwaltung',
]

export function isProtectedPath(path: string): boolean {
  const normalizedPath = normalizePath(path)
  return !!getAccessRule(normalizedPath) || protectedRoots.some(root =>
    normalizedPath === root || normalizedPath.startsWith(`${root}/`),
  )
}