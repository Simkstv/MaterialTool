
import { computed } from 'vue'

import {
  organizationModules,
  type OrganizationModuleKey,
  type OrganizationModuleSettings,
} from '@/lib/organizationModules'

export function useOrganizationModules() {
  const modules = useState<OrganizationModuleSettings>(
    'organization-modules',
    () => ({
      actions: false,
      cookbook: false,
      material: true,
      scanner: true,
      damages: false,
      inventur: false,
      stammdata: false,
      admin: false,
    }),
  )

  // Modulstatus überprüfen
  function isModuleEnabled(
    key: OrganizationModuleKey,
  ): boolean {
    return modules.value[key] === true
  }

  // Modul aktivieren oder deaktivieren
  function setModuleEnabled(
    key: OrganizationModuleKey,
    enabled: boolean,
  ) {
    modules.value[key] = enabled
  }

  // Navigationseintrag überprüfen
  function isNavigationEnabled(path: string): boolean {
    const module = organizationModules.find(
      item => item.url === path,
    )

    // Nicht konfigurierbare Navigationseinträge
    // bleiben von der Modulverwaltung unberührt.
    if (!module) return true

    return isModuleEnabled(module.key)
  }

  // Anzahl aktiver Module
  const activeModuleCount = computed(() =>
    Object.values(modules.value)
      .filter(Boolean)
      .length,
  )

  const totalModuleCount = organizationModules.length

  return {
    modules,

    activeModuleCount,
    totalModuleCount,

    isModuleEnabled,
    setModuleEnabled,
    isNavigationEnabled,
  }
}
