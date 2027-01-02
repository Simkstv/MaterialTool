import type { Component } from 'vue'

import { Users } from '@lucide/vue'

export type PermissionScope = 'platform' | 'organization'

export interface AccessRule {
  scope: PermissionScope
  permissions: string[]
  mode?: 'all' | 'any'
  requiredOrganizationRole?: 'OrganizationAdmin'
  /** Gilt auch für Tool-Admins, aber nur in der ausgewählten Organisation. */
  allowPlatformAdmin?: boolean
  requiredPlatformRole?: 'PlatformAdmin'
  /** Nur für echte Mitglieder, nicht mit temporärem Zugriff. */
  requiresMembership?: boolean
  /** Zugriff, sobald mindestens eine dieser Routen freigegeben ist. */
  anyOfRoutes?: string[]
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
    anyOfRoutes?: never
  }
)

// The organization user-management API authorizes the actual system admin
// role, not just User.view. Platform admins manage other organizations only
// below /toolverwaltung/organisationen.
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

  // Organization-scoped feature routes.
  '/actions': actionMembershipRule,
  '/tasks': actionMembershipRule,
  // Das Backend liefert nur Neuigkeiten aus Bereichen, die das Konto sehen darf.
  '/news': { scope: 'organization', permissions: [] },
  '/cookbook': { scope: 'organization', permissions: ['Cookbook.view'] },
  '/material': { scope: 'organization', permissions: ['Material.view'] },
  '/material/gruppen': { scope: 'organization', permissions: ['Material.view'] },
  '/scanner': { scope: 'organization', permissions: ['Material.view', 'QRCode.scan'] },
  '/damages': { scope: 'organization', permissions: ['Damage.view'] },
  '/inventur': { scope: 'organization', permissions: ['Inventory.view'] },

  // Stammesverwaltung: eine Seite, deren Bereiche (administrationTabs) jeweils
  // die Regel ihres früheren Einzelpfads behalten.
  '/admin': {
    scope: 'organization',
    permissions: [],
    anyOfRoutes: [
      '/admin/OrganisationsManagement', '/admin/UserManagement', '/admin/AccountRequests', '/admin/Roles',
      '/stammdata', '/admin/AuditLog', '/admin/AccessHistory',
    ],
    navigation: {
      title: 'Stammesverwaltung',
      group: 'Verwaltung',
      icon: Users,
    },
  },
  '/admin/OrganisationsManagement': organizationAdminRule,
  '/admin/UserManagement': organizationAdminRule,
  '/admin/AccountRequests': organizationAdminRule,
  '/admin/Roles': organizationAdminRule,
  // Kein eigener Tab: Name, Beschreibung und Bild im Tab „Organisation“ ändern.
  '/admin/OrganizationDetails': organizationAdminRule,
  '/admin/AuditLog': { scope: 'organization', permissions: ['AuditLog.view'] },
  // Zugriffe von Tool-Admins: ohne Ausnahme für sie, das Backend verlangt die Rolle selbst.
  '/admin/AccessHistory': { scope: 'organization', permissions: [], requiredOrganizationRole: 'OrganizationAdmin', requiresMembership: true },
  '/stammdata': { scope: 'organization', permissions: ['MasterData.view'] },

  // Tool-Verwaltung (nur über das Account-Fenster erreichbar, nicht in der Sidebar).
  // Auch hier sind die Unterpfade Zugriffsregeln der Bereiche, keine eigenen Seiten.

  '/toolverwaltung': {
    scope: 'platform',
    permissions: [
      'Platform.settings.view',
      'Organization.view',
      'Platform.users.view',
      'Platform.auditLog.view',
    ],
    mode: 'any',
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

  // Module und Mitglieder beliebiger Organisationen; das Backend verlangt die Rolle selbst.
  '/toolverwaltung/OrganizationManagement': {
    scope: 'platform',
    permissions: ['Organization.view'],
    requiredPlatformRole: 'PlatformAdmin',
  },

  // Anfragen sehen und entscheiden darf im Backend nur die Rolle selbst, nicht das Leserecht für Benutzer.
  '/toolverwaltung/AccountRequests': {
    scope: 'platform',
    permissions: ['Platform.users.view'],
    requiredPlatformRole: 'PlatformAdmin',
  },

  '/toolverwaltung/OrganizationRequests': {
    scope: 'platform',
    permissions: ['Platform.users.view'],
    requiredPlatformRole: 'PlatformAdmin',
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
    pattern: /^\/toolverwaltung\/organisationen\/[^/]+$/,
    rule: { scope: 'platform', permissions: ['Organization.view'] },
  },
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

/** Pfad, dessen Modul für die Seite aktiv sein muss; Aufgaben gehören zu den Aktionen. */
export function getModulePath(path: string): string {
  return normalizePath(path) === '/tasks' ? '/actions' : path
}

// Unregistered routes below these roots are denied rather than accidentally
// becoming public to every signed-in user when a new page is introduced.
const protectedRoots = [
  '/actions', '/tasks', '/news', '/cookbook', '/material', '/scanner', '/damages',
  '/inventur', '/stammdata', '/admin', '/toolverwaltung',
]

export function isProtectedPath(path: string): boolean {
  const normalizedPath = normalizePath(path)
  return !!getAccessRule(normalizedPath) || protectedRoots.some(root =>
    normalizedPath === root || normalizedPath.startsWith(`${root}/`),
  )
}