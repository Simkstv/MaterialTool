import { toast } from 'vue-sonner'
import { isNavigationFailure, NavigationFailureType } from 'vue-router'
import { platformOrganizationsPath } from '@/lib/administrationTabs'
import { HOME_ROUTE } from '@/lib/homePath'
import { isTemporaryOrganization } from '@/lib/organizationAccess'

// The profile belongs to the account and shows no organization data. It is open
// to every account, so leaving the old organization never ends in a 403.
const NEUTRAL_PATH = '/user'

const unavailable = 'Diese Organisation ist für dein Konto nicht mehr verfügbar.'
const failed = 'Die Organisation konnte nicht gewechselt werden.'

export function useOrganizationSwitch() {
  const router = useRouter()
  const {
    user, organizations, activeOrganization, ownOrganization, selectOrganization, clearOrganization, fetchUser,
    // Gemeinsam, weil das Layout beim Wechsel neu aufgebaut wird und die Profilseite nur Zwischenstation ist.
    switchingOrganization: switching,
  } = useCurrentUser()

  async function switchOrganization(id: string) {
    if (switching.value || id === activeOrganization.value?.id) return
    if (!organizations.value.some(org => org.id === id)) return

    const accountId = user.value.id
    switching.value = true
    try {
      // Leave the previous organization's page before applying its replacement.
      // The global route middleware revalidates the account on navigation.
      if (router.currentRoute.value.path !== NEUTRAL_PATH) {
        const failure = await router.replace(NEUTRAL_PATH)
        if (failure || router.currentRoute.value.path !== NEUTRAL_PATH) return
      } else if (!await fetchUser()) {
        await router.replace('/auth/login')
        return
      }

      // The membership or signed-in account may have changed during the request.
      if (user.value.id !== accountId || !selectOrganization(id)) {
        toast.error(unavailable)
        return
      }
      await router.replace(HOME_ROUTE)
    } catch {
      toast.error(failed)
    } finally {
      switching.value = false
    }
  }

  /** Öffnet eine Organisation, deren Freigabe gerade erst begonnen hat. */
  async function openOrganization(id: string) {
    if (switching.value) return
    try {
      await fetchUser()
    } catch {
      toast.error(failed)
      return
    }
    if (!organizations.value.some(org => org.id === id)) {
      toast.error(unavailable)
      return
    }
    if (id === activeOrganization.value?.id) await router.push(HOME_ROUTE)
    else await switchOrganization(id)
  }

  /** Verlässt die temporäre Organisation: zurück in die eigene, sonst in die Tool-Verwaltung. */
  async function leaveTemporaryOrganization() {
    if (switching.value || !activeOrganization.value || !isTemporaryOrganization(activeOrganization.value)) return
    if (ownOrganization.value) return switchOrganization(ownOrganization.value.id)
    switching.value = true
    try {
      const failure = await router.push(platformOrganizationsPath)
      if (failure && !isNavigationFailure(failure, NavigationFailureType.duplicated)) return
      clearOrganization()
    } catch {
      toast.error(failed)
    } finally {
      switching.value = false
    }
  }

  return { switching, switchOrganization, openOrganization, leaveTemporaryOrganization }
}
