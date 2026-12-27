import { computed } from 'vue'
import type { Component } from 'vue'

import { accessMap } from '@/lib/accessMap'
import { organizationModules } from '@/lib/organizationModules'

import { usePermissions } from '@/composables/usePermissions'
import { useOrganizationModules } from '@/composables/useOrganizationModules'

interface NavigationItem {
  title: string
  url: string
  icon: Component
  mobileOnly?: boolean
}

interface NavigationGroup {
  label: string
  items: NavigationItem[]
}

export function useNavigation() {
  const { canAccessRoute } = usePermissions()
  const { isNavigationEnabled } = useOrganizationModules()

  const navigation = computed<NavigationGroup[]>(() => {

    // Feste Navigationseinträge aus der AccessMap
    const systemItems = Object.entries(accessMap)
      .flatMap(([url, rule]) => {
        if (!rule?.navigation) return []

        return [{
          ...rule.navigation,
          url,
        }]
      })

    // Navigationseinträge zusammenführen (Allgemein -> Module -> Verwaltung)
    const items = [
      ...systemItems.filter(item => item.group === 'Allgemein'),
      ...organizationModules,
      ...systemItems.filter(item => item.group !== 'Allgemein'),
    ]

    // Navigation gruppieren
    const groups = new Map<string, NavigationGroup>()
    const seen = new Set<string>()

    for (const item of items) {

      // Berechtigungen überprüfen
      if (!canAccessRoute(item.url)) continue

      // Modulstatus überprüfen
      if (!isNavigationEnabled(item.url)) continue

      // Doppelte Navigationseinträge verhindern
      const path = item.url.toLowerCase()

      if (seen.has(path)) continue
      seen.add(path)

      // Gruppe erstellen
      if (!groups.has(item.group)) {
        groups.set(item.group, {
          label: item.group,
          items: [],
        })
      }

      // Navigationseintrag hinzufügen
      groups.get(item.group)!.items.push({
        title: item.title,
        url: item.url,
        icon: item.icon,
        mobileOnly: 'mobileOnly' in item ? item.mobileOnly : undefined,
      })
    }

    return Array.from(groups.values())
  })

  const mainNavigation = computed<NavigationGroup[]>(() =>
    navigation.value.filter(group => group.label !== 'Verwaltung'),
  )

  const adminNavigation = computed<NavigationGroup[]>(() =>
    navigation.value.filter(group => group.label === 'Verwaltung'),
  )

  return {
    navigation,
    mainNavigation,
    adminNavigation,
  }
}