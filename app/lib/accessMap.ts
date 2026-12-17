import type { Component } from 'vue'

import {
  LayoutGrid,
  BrickWallShield,
  ShieldKeyhole,
  ShieldBan,
} from '@lucide/vue'

export type PermissionScope = 'platform' | 'organization'

export interface AccessRule {
  scope: PermissionScope
  permissions: string[]
  mode?: 'all' | 'any'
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

export const accessMap: Partial<Record<string, AccessMapEntry>> = {

  // Übersicht

  '/dashboard': {
    navigation: {
      title: 'Übersicht',
      group: '',
      icon: LayoutGrid,
    },
  },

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

  '/toolverwaltung/ToolAdministration': {
    scope: 'platform',
    permissions: ['Platform.settings.view'],
    navigation: {
      title: 'Tool-Administration',
      group: 'Tool Verwaltung',
      icon: BrickWallShield,
    },
  },

  '/toolverwaltung/StammAdministration': {
    scope: 'platform',
    permissions: ['Organization.view'],
    navigation: {
      title: 'Stamm-Administration',
      group: 'Tool Verwaltung',
      icon: ShieldKeyhole,
    },
  },

  '/toolverwaltung/UserAdministration': {
    scope: 'platform',
    permissions: ['Platform.users.view'],
    navigation: {
      title: 'User-Administration',
      group: 'Tool Verwaltung',
      icon: ShieldBan,
    },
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

export function getAccessRule(path: string): AccessRule | undefined {
  const entry = normalizedAccessMap.get(normalizePath(path))

  if (!entry?.scope) return undefined

  return entry
}

export function isProtectedPath(path: string): boolean {
  const normalizedPath = normalizePath(path)

  return (
    !!getAccessRule(normalizedPath) ||
    normalizedPath === '/toolverwaltung' ||
    normalizedPath.startsWith('/toolverwaltung/')
  )
}