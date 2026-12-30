import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { usePermissions } from '@/composables/usePermissions'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { materialApi } from '@/services/materialApi'
import { createMaterialReadSession, emptyMaterialReadState } from '@/lib/materialRead'
import { createMaterialWriteSession, type MaterialWritePayload, type MaterialWriteResult } from '@/lib/materialWrite'
import { isValidRealtimeId } from '@/lib/realtimeEvents'

import type { MaterialPresetWritePayload } from '@/lib/materialPreset'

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
  const saving = ref(false)
  const writer = createMaterialWriteSession(() => mounted ? contextKey.value : null,
    session.load, value => { saving.value = value })
  function write(operation: (organizationId: string) => Promise<unknown>): Promise<MaterialWriteResult> {
    const id = context.value?.organizationId
    if (!id || state.value.status !== 'ready') return Promise.resolve({ status: 'stale' })
    return writer.run(() => operation(id))
  }
  const realtimeTarget = computed(() => {
    const orgId = context.value?.organizationId
    if (!orgId || !isValidRealtimeId(orgId)) return null
    return { organizationId: orgId }
  })
  useRealtimeEvents({
    target: realtimeTarget,
    onEvent(event) {
      if (
        event.type === 'material.changed'
        || event.type === 'scanner.return.changed'
        || event.type === 'damage.changed'
      ) {
        if (mounted && context.value) void session.load({ silent: true })
      }
    },
    onReconnect() {
      if (mounted && context.value) void session.load({ silent: true })
    },
  })
  watch(contextKey, () => {
    writer.invalidate()
    session.invalidate()
    if (mounted && !frontendOnly) void session.load()
  }, { flush: 'sync' })
  onMounted(() => {
    mounted = true
    if (!frontendOnly) void session.load()
  })
  onScopeDispose(() => {
    mounted = false
    writer.invalidate()
    session.invalidate()
  })
  return {
    state, reload: session.load, frontendOnly, saving,
    create: (payload: MaterialWritePayload) => write(id => materialApi.create(id, payload)),
    createFromPreset: (payload: MaterialPresetWritePayload) => write(id => materialApi.createFromPreset(id, payload)),
    update: (materialId: number, revision: number, payload: MaterialWritePayload) => write(id => materialApi.update(id, materialId, revision, payload)),
    remove: (materialId: number, revision: number) => write(id => materialApi.remove(id, materialId, revision)),
  }
}
