import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import { accountRequestApi } from '@/services/accountRequestApi'

/** Offene Anfragen aller Organisationen für die Tool-Verwaltung; 0 ohne Zugriff. */
export function usePendingPlatformRequestCount() {
  const { frontendOnly } = useCurrentUser()
  const { canAccessRoute } = usePermissions()
  const { cleared } = useAdminNotice()
  const accounts = ref(0)
  const organizations = ref(0)
  let controller: AbortController | undefined

  async function refresh() {
    controller?.abort()
    if (frontendOnly || !cleared.value || !canAccessRoute('/toolverwaltung/AccountRequests')) return
    const current = controller = new AbortController()
    try {
      const items = await accountRequestApi.listForPlatform('pending', current.signal)
      if (current.signal.aborted) return
      organizations.value = items.filter(item => item.isNewOrganization).length
      accounts.value = items.length - organizations.value
    }
    catch {
      // The list itself reports load errors; the badge just stays hidden.
      if (!current.signal.aborted) accounts.value = organizations.value = 0
    }
  }

  onMounted(refresh)
  watch(cleared, () => void refresh())
  onScopeDispose(() => controller?.abort())

  return { accounts, organizations, total: computed(() => accounts.value + organizations.value), refresh }
}
