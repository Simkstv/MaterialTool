
import {
  Tent,
  CookingPot,
  Package,
  ScanLine,
  TriangleAlert,
  ListTodo,
  Database,
  UserRoundCog,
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
    title: 'Material',
    description: 'Materialbestände verwalten',
    group: 'Material & Lager',
    url: '/material',
    icon: Package,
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
    description: 'Schadensmeldungen verwalten',
    group: 'Verwaltung',
    url: '/damages',
    icon: TriangleAlert,
  },
  {
    key: 'inventur',
    title: 'Inventur',
    description: 'Materialbestände überprüfen',
    group: 'Verwaltung',
    url: '/inventur',
    icon: ListTodo,
  },
  {
    key: 'stammdata',
    title: 'Stammdaten',
    description: 'Organisationsbezogene Stammdaten',
    group: 'Verwaltung',
    url: '/stammdata',
    icon: Database,
  },
  {
    key: 'admin',
    title: 'Admin',
    description: 'Organisation verwalten',
    group: 'Verwaltung',
    url: '/admin',
    icon: UserRoundCog,
  },
] as const

export type OrganizationModuleKey =
  typeof organizationModules[number]['key']

export type OrganizationModuleSettings =
  Record<OrganizationModuleKey, boolean>
