import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { usePermissions } from '@/composables/usePermissions'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { materialApi } from '@/services/materialApi'
import { createMaterialReadSession, emptyMaterialReadState } from '@/lib/materialRead'

export function useMaterialInventory() {
  const { user, activeOrganization, frontendOnly } = useCurrentUser()
  const { hasPermission } = usePermissions()
  const { isModuleEnabled } = useOrganizationModules()
  const state = ref(emptyMaterialReadState())
  const context = computed(() => {
    const organizationId = activeOrganization.value?.id
    if (frontendOnly || !user.value.id || !organizationId
      || !hasPermission('Material.view') || !isModuleEnabled('material')) return null
    return { userId: user.value.id, organizationId }
  })
  const contextKey = computed(() => context.value ? JSON.stringify(context.value) : null)
  const session = createMaterialReadSession(
    () => context.value,
    (id, signal) => materialApi.getAll(id, signal),
    next => { state.value = next },
  )
  let mounted = false
  watch(contextKey, () => {
    session.invalidate()
    if (mounted && !frontendOnly) void session.load()
  }, { flush: 'sync' })
  onMounted(() => {
    mounted = true
    if (!frontendOnly) void session.load()
  })
  onScopeDispose(() => {
    mounted = false
    session.invalidate()
  })
  return { state, reload: session.load, frontendOnly }
}
