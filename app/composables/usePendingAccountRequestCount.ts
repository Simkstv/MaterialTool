import { computed, onScopeDispose, ref, watch } from 'vue'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { accountRequestApi } from '@/services/accountRequestApi'

/** Offene Account-Anfragen der aktiven Organisation; 0 ohne Zugriff. */
export function usePendingAccountRequestCount() {
  const { activeOrganizationId, frontendOnly } = useCurrentUser()
  const { canAccessRoute } = usePermissions()
  const { cleared } = useAdminNotice()
  const count = ref(0)
  let controller: AbortController | undefined

  const organizationId = computed(() =>
    !frontendOnly && cleared.value && canAccessRoute('/admin/AccountRequests') ? activeOrganizationId.value || null : null)

  async function load() {
    controller?.abort()
    const id = organizationId.value
    if (!id || !import.meta.client) return
    const current = controller = new AbortController()
    try {
      const items = await accountRequestApi.list(id, 'pending', current.signal)
      if (!current.signal.aborted) count.value = items.length
    }
    catch {
      // The tab itself reports load errors; the badge just stays hidden.
      if (!current.signal.aborted) count.value = 0
    }
  }

  useRealtimeEvents({
    target: computed(() => organizationId.value ? { organizationId: organizationId.value } : null),
    // Own approvals and rejections have to update the badge as well.
    ignoreSelf: false,
    onEvent(event) { if (event.type === 'account_request.changed') void load() },
    onReconnect: () => void load(),
  })

  watch(organizationId, () => {
    count.value = 0
    void load()
  }, { immediate: true })
  onScopeDispose(() => controller?.abort())

  return count
}
