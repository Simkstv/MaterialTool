import type { Component } from 'vue'

import { Building2, Database, History, Shield, UserPlus, Users } from '@lucide/vue'

export type OrganizationAdminTabId = 'uebersicht' | 'mitglieder' | 'anfragen' | 'rollen' | 'stammdaten' | 'protokoll'

export interface OrganizationAdminTab {
  value: OrganizationAdminTabId
  label: string
  icon: Component
  /** Zugriffsregel aus der accessMap, die den Tab freigibt. */
  accessPath: string
}

export const organizationAdminTabs: readonly OrganizationAdminTab[] = [
  { value: 'uebersicht', label: 'Übersicht', icon: Building2, accessPath: '/admin/OrganisationsManagement' },
  { value: 'mitglieder', label: 'Mitglieder', icon: Users, accessPath: '/admin/UserManagement' },
  { value: 'anfragen', label: 'Account-Anfragen', icon: UserPlus, accessPath: '/admin/AccountRequests' },
  { value: 'rollen', label: 'Rollen', icon: Shield, accessPath: '/admin/Roles' },
  { value: 'stammdaten', label: 'Stammdaten', icon: Database, accessPath: '/stammdata' },
  { value: 'protokoll', label: 'Änderungsprotokoll', icon: History, accessPath: '/admin/AuditLog' },
]
