
import {
  Tent,
  CookingPot,
  Package,
  Layers,
  ScanLine,
  TriangleAlert,
  ListTodo,
  Database,
} from '@lucide/vue'

export const organizationModules = [
  {
    key: 'actions',
    title: 'Aktionen',
    description: 'Aktionen und Veranstaltungen planen',
    group: 'Allgemein',
    url: '/actions',
    icon: Tent,
  },
  {
    key: 'cookbook',
    title: 'Kochbuch',
    description: 'Rezepte und Verpflegung verwalten',
    group: 'Allgemein',
    url: '/cookbook',
    icon: CookingPot,
  },
  {
    key: 'material',
    title: 'Materialliste',
    description: 'Einzelmaterial verwalten',
    group: 'Material',
    url: '/material',
    icon: Package,
  },
  {
    key: 'materialGroups',
    title: 'Materialgruppen',
    description: 'Materialgruppen verwalten',
    group: 'Material',
    url: '/material/gruppen',
    icon: Layers,
  },
  {
    key: 'scanner',
    title: 'QR-Scanner',
    description: 'Material über QR-Codes erfassen',
    group: 'Material',
    url: '/scanner',
    icon: ScanLine,
    mobileOnly: true,
  },
  {
    key: 'damages',
    title: 'Schäden',
    description: 'Schäden und offene Probleme verwalten',
    group: 'Material',
    url: '/damages',
    icon: TriangleAlert,
  },
] as const

export type OrganizationModuleKey =
  typeof organizationModules[number]['key']

export type OrganizationModuleSettings =
  Record<OrganizationModuleKey, boolean>

export interface OrganizationModules {
  /** Eigene Auswahl der Organisation. */
  settings: OrganizationModuleSettings
  /** true = von der Tool-Verwaltung gesperrt. */
  locked: OrganizationModuleSettings
}

// Resolve the most specific module so material groups remain independently configurable.
export function getModuleForPath(path: string): OrganizationModuleKey | undefined {
  const normalized = path.toLowerCase().replace(/\/+$/, '')
  return [...organizationModules]
    .sort((a, b) => b.url.length - a.url.length)
    .find(item => normalized === item.url || normalized.startsWith(`${item.url}/`))?.key
}

export function createModuleSettings(enabled: boolean): OrganizationModuleSettings {
  return Object.fromEntries(organizationModules.map(item => [item.key, enabled])) as OrganizationModuleSettings
}

export function isModuleSettings(value: unknown): value is OrganizationModuleSettings {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === organizationModules.length
    && organizationModules.every(item => Object.hasOwn(value, item.key)
      && typeof (value as Record<string, unknown>)[item.key] === 'boolean')
}
