import type { OrganizationRolePermission } from '@/services/organizationRoleApi'

const labels: Record<string, string> = {
  Material: 'Material', Damage: 'Schäden', User: 'Benutzerverwaltung',
  MasterData: 'Stammdaten', Cookbook: 'Kochbuch', Inventory: 'Inventur',
  QRCode: 'QR-Codes', Role: 'Rollenverwaltung', Task: 'Aufgaben',
  Settings: 'Organisationseinstellungen', AuditLog: 'Änderungsprotokoll',
  Dashboard: 'Dashboard',
}

export function groupRolePermissions(permissions: readonly OrganizationRolePermission[]) {
  const groups = new Map<string, OrganizationRolePermission[]>()
  for (const permission of permissions) {
    const group = groups.get(permission.root) ?? []
    group.push(permission)
    groups.set(permission.root, group)
  }
  return [...groups].map(([root, entries]) => ({
    root,
    label: Object.hasOwn(labels, root) ? labels[root]! : root,
    entries: [...entries].sort((a, b) =>
      Number(b.key === root + '.all') - Number(a.key === root + '.all') || a.key.localeCompare(b.key)),
  })).sort((a, b) => a.label.localeCompare(b.label, 'de'))
}

// Match PermissionService exactly: the wildcard is the FIRST key segment.
export function coveredByWildcard(key: string, selected: readonly string[]): boolean {
  const separator = key.indexOf('.')
  const wildcard = separator > 0 ? key.slice(0, separator) + '.all' : key
  return wildcard !== key && selected.includes(wildcard)
}

export function samePermissionKeys(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && new Set(a).size === a.length && new Set(b).size === b.length
    && a.every(key => b.includes(key))
}
