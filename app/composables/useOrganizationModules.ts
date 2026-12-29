import { computed } from 'vue'
import { useCurrentUser } from '@/composables/useCurrentUser'
import {
  organizationModules,
  createModuleSettings,
  getModuleForPath,
  isModuleSettings,
  type OrganizationModuleKey,
} from '@/lib/organizationModules'

export function useOrganizationModules() {
  const { activeOrganization } = useCurrentUser()
  // Use only server-confirmed settings for the current membership. Missing or
  // invalid settings fail closed, not to the defaults of a different Stamm.
  const modules = computed(() => {
    const settings = activeOrganization.value?.modules
    return isModuleSettings(settings) ? settings : createModuleSettings(false)
  })

  function isModuleEnabled(key: OrganizationModuleKey): boolean {
    return modules.value[key] === true
  }

  function isNavigationEnabled(path: string): boolean {
    const key = getModuleForPath(path)
    return !key || isModuleEnabled(key)
  }

  const activeModuleCount = computed(() => Object.values(modules.value).filter(Boolean).length)
  const totalModuleCount = organizationModules.length

  return { modules, activeModuleCount, totalModuleCount, isModuleEnabled, isNavigationEnabled }
}
