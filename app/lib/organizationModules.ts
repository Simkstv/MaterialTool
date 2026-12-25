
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
    group: 'Planung',
    url: '/actions',
    icon: Tent,
  },
  {
    key: 'cookbook',
    title: 'Kochbuch',
    description: 'Rezepte und Verpflegung verwalten',
    group: 'Planung',
    url: '/cookbook',
    icon: CookingPot,
  },
  {
    key: 'material',
    title: 'Materialliste',
    description: 'Einzelmaterial verwalten',
    group: 'Material & Lager',
    url: '/material',
    icon: Package,
  },
  {
    key: 'materialGroups',
    title: 'Materialgruppen',
    description: 'Materialgruppen verwalten',
    group: 'Material & Lager',
    url: '/material/gruppen',
    icon: Layers,
  },
  {
    key: 'scanner',
    title: 'QR-Scanner',
    description: 'Material über QR-Codes erfassen',
    group: 'Material & Lager',
    url: '/scanner',
    icon: ScanLine,
  },
  {
    key: 'damages',
    title: 'Schäden',
    description: 'Schäden und offene Probleme verwalten',
    group: 'Material & Lager',
    url: '/damages',
    icon: TriangleAlert,
  },
] as const

export type OrganizationModuleKey =
  typeof organizationModules[number]['key']

export type OrganizationModuleSettings =
  Record<OrganizationModuleKey, boolean>
