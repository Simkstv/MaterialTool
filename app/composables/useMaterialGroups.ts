import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { usePermissions } from '@/composables/usePermissions'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { materialGroupApi } from '@/services/materialGroupApi'
import { createGroupReadSession, emptyGroupState, groupWriteError, type MaterialGroupWritePayload } from '@/lib/materialGroups'
import { createMaterialWriteSession, type MaterialWriteResult } from '@/lib/materialWrite'
import { isValidRealtimeId } from '@/lib/realtimeEvents'

export function useMaterialGroups() {
  const { user, activeOrganization, frontendOnly } = useCurrentUser()
  const { hasPermission } = usePermissions()
  const { isModuleEnabled } = useOrganizationModules()
  const context = computed(() => {
    const organizationId = activeOrganization.value?.id
    if (frontendOnly || !user.value.id || !organizationId
      || !hasPermission('Material.view') || !isModuleEnabled('materialGroups')) return null
    return { userId: user.value.id, organizationId }
  })
  const contextKey = computed(() => context.value ? JSON.stringify(context.value) : null)
  const state = ref(emptyGroupState())
  const session = createGroupReadSession(() => context.value, materialGroupApi.getAll, next => { state.value = next })
  let mounted = false
  const saving = ref(false)
  const writer = createMaterialWriteSession(() => mounted ? contextKey.value : null,
    () => session.load({ silent: true }), value => { saving.value = value }, groupWriteError)
  function write(operation: (id: string) => Promise<unknown>): Promise<MaterialWriteResult> {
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
      if (event.type === 'material.group.changed' || event.type === 'material.changed') {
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
    if (mounted && context.value) void session.load()
  }, { flush: 'sync' })
  onMounted(() => { mounted = true; if (context.value) void session.load() })
  onScopeDispose(() => { mounted = false; writer.invalidate(); session.invalidate() })
  async function create(payload: MaterialGroupWritePayload) {
    let id: number | null = null
    const result = await write(async org => { id = (await materialGroupApi.create(org, payload)).id })
    return { result, id: result.status === 'success' ? id : null }
  }
  return {
    state, contextKey, saving, reload: session.load, create,
    update: (id: number, payload: MaterialGroupWritePayload) => write(org => materialGroupApi.update(org, id, payload)),
    archive: (id: number, revision: number) => write(org => materialGroupApi.archive(org, id, revision)),
  }
}
