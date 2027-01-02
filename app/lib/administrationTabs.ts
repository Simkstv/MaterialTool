import type { Component } from 'vue'

import { Blocks, Building2, Database, FileText, History, Settings, Shield, ShieldAlert, UserPlus, Users } from '@lucide/vue'

import type { OrganizationStatus } from '../types/dto/organizationCreation'
import type { OrganizationModuleKey } from './organizationModules'
import { editableLegalDocumentKeys, editableLegalDocuments } from './legalDocuments'

export interface AdministrationSection {
  value: string
  label: string
  /** Zugriffsregel aus der accessMap, die den Bereich freigibt. */
  accessPath: string
  /** Zusätzlich nötige Organisationsrechte, ohne die der Inhalt leer bliebe. */
  permissions?: readonly string[]
  /** Modul, das für die ausgewählte Organisation aktiv sein muss. */
  module?: OrganizationModuleKey
}

export interface AdministrationTab {
  value: string
  label: string
  icon: Component
  /** Mit nur einem Bereich entfällt die zweite Navigation. */
  sections: readonly AdministrationSection[]
}

export interface AdministrationArea {
  tabs: readonly AdministrationTab[]
  /** Frühere Werte von `?tab=`, damit gespeicherte Adressen weiter funktionieren. */
  aliases?: Readonly<Record<string, { tab: string; section?: string }>>
}

const single = (value: string, label: string, icon: Component, accessPath: string): AdministrationTab =>
  ({ value, label, icon, sections: [{ value, label, accessPath }] })

/** Stammesverwaltung: nur die aktuell ausgewählte Organisation. */
export const organizationAdministration: AdministrationArea = {
  tabs: [
    single('organisation', 'Organisation', Building2, '/admin/OrganisationsManagement'),
    {
      value: 'mitglieder',
      label: 'Mitglieder',
      icon: Users,
      sections: [
        { value: 'liste', label: 'Mitglieder', accessPath: '/admin/UserManagement' },
        { value: 'anfragen', label: 'Account-Anfragen', accessPath: '/admin/AccountRequests' },
      ],
    },
    single('rollen', 'Rollen und Berechtigungen', Shield, '/admin/Roles'),
    {
      value: 'stammdaten',
      label: 'Stammdaten',
      icon: Database,
      sections: [
        { value: 'lagerorte', label: 'Lagerorte', accessPath: '/stammdata' },
        { value: 'materialvorlagen', label: 'Materialvorlagen', accessPath: '/stammdata', permissions: ['Material.view'], module: 'material' },
        { value: 'zutaten', label: 'Zutaten', accessPath: '/stammdata', permissions: ['Cookbook.view'], module: 'cookbook' },
        { value: 'kategorien', label: 'Kategorien', accessPath: '/stammdata' },
      ],
    },
    single('protokoll', 'Protokoll', History, '/admin/AuditLog'),
    single('zugriffe', 'Zugriffe', ShieldAlert, '/admin/AccessHistory'),
  ],
  aliases: {
    uebersicht: { tab: 'organisation' },
    anfragen: { tab: 'mitglieder', section: 'anfragen' },
  },
}

/** Tool-Verwaltung: alles, was über einzelne Organisationen hinausgeht. */
export const platformAdministration: AdministrationArea = {
  tabs: [
    single('organisationen', 'Organisationen', Building2, '/toolverwaltung/StammAdministration'),
    single('benutzer', 'Benutzer', Users, '/toolverwaltung/UserAdministration'),
    {
      value: 'anfragen',
      label: 'Anfragen',
      icon: UserPlus,
      sections: [
        { value: 'accounts', label: 'Accounts', accessPath: '/toolverwaltung/AccountRequests' },
        { value: 'organisationen', label: 'Neue Organisationen', accessPath: '/toolverwaltung/OrganizationRequests' },
      ],
    },
    {
      value: 'inhalte',
      label: 'Inhalte',
      icon: FileText,
      sections: [
        { value: 'programmdaten', label: 'Programmdaten', accessPath: '/toolverwaltung/ContentAdministration' },
        { value: 'branding', label: 'Logo & Tab-Icon', accessPath: '/toolverwaltung/ContentAdministration' },
        ...editableLegalDocumentKeys.map(key => ({
          value: key,
          label: editableLegalDocuments[key].title,
          accessPath: '/toolverwaltung/ContentAdministration',
        })),
      ],
    },
    single('system', 'System', Settings, '/toolverwaltung/ToolAdministration'),
    single('protokoll', 'Protokoll', History, '/toolverwaltung/AuditLog'),
  ],
}

export const organizationStatusLabels: Record<OrganizationStatus, string> = {
  active: 'Aktiv', suspended: 'Gesperrt', archived: 'Archiviert',
}

export const platformOrganizationsPath = '/toolverwaltung?tab=organisationen'

/** Einziger Zugang zu Organisationen, in denen ein Tool-Admin nicht Mitglied ist. */
export function platformOrganizationPath(organizationId: string): string {
  return `/toolverwaltung/organisationen/${encodeURIComponent(organizationId)}`
}

/** Eine Organisation in der Tool-Verwaltung. Module und Mitglieder verlangen im Backend eine aktive Organisation. */
export function platformOrganizationAdministration(active: boolean): AdministrationArea {
  return {
    tabs: [
      single('daten', 'Organisationsdaten', Building2, '/toolverwaltung/StammAdministration'),
      ...(active
        ? [
            single('module', 'Module', Blocks, '/toolverwaltung/OrganizationManagement'),
            single('mitglieder', 'Mitglieder', Users, '/toolverwaltung/OrganizationManagement'),
          ]
        : []),
      single('protokoll', 'Protokoll', History, '/toolverwaltung/AuditLog'),
    ],
  }
}

/** Nur freigegebene Bereiche; Tabs ohne freigegebenen Bereich entfallen ganz. */
export function visibleAdministrationTabs(
  area: AdministrationArea,
  canOpen: (section: AdministrationSection) => boolean,
): AdministrationTab[] {
  return area.tabs
    .map(tab => ({ ...tab, sections: tab.sections.filter(canOpen) }))
    .filter(tab => tab.sections.length > 0)
}

/** Tab und Bereich zur Adresse. Unbekannte oder gesperrte Werte führen zum ersten freigegebenen Bereich. */
export function resolveAdministrationLocation(
  tabs: readonly AdministrationTab[],
  query: { tab?: unknown; bereich?: unknown },
  aliases: AdministrationArea['aliases'] = {},
): { tab: AdministrationTab; section: AdministrationSection } | null {
  const alias = typeof query.tab === 'string' && Object.hasOwn(aliases, query.tab) ? aliases[query.tab] : undefined
  const tab = tabs.find(item => item.value === (alias?.tab ?? query.tab)) ?? tabs[0]
  if (!tab) return null
  const wanted = alias?.section ?? query.bereich
  return { tab, section: tab.sections.find(item => item.value === wanted) ?? tab.sections[0]! }
}
