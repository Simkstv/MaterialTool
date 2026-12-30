import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { usePermissions } from '@/composables/usePermissions'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { materialPresetApi } from '@/services/materialPresetApi'
import {
  createMaterialPresetReadSession,
  emptyMaterialPresetCatalogState,
  materialPresetCatalogWriteError,
  type MaterialPresetCatalogWritePayload,
} from '@/lib/materialPresetCatalog'
import { createMaterialWriteSession, type MaterialWriteResult } from '@/lib/materialWrite'
import { isValidRealtimeId } from '@/lib/realtimeEvents'

export interface UseMaterialPresetsOptions {
  enabled?: () => boolean
}

export function useMaterialPresets(options: UseMaterialPresetsOptions = {}) {
  const { user, activeOrganization, frontendOnly } = useCurrentUser()
  const { hasPermission } = usePermissions()
  const { isModuleEnabled } = useOrganizationModules()
  const state = ref(emptyMaterialPresetCatalogState())
  const context = computed(() => {
    const organizationId = activeOrganization.value?.id
    const enabled = options.enabled ? options.enabled() : true
    if (!enabled || frontendOnly || !user.value.id || !organizationId
      || !hasPermission('Material.view') || !isModuleEnabled('material')) {
      return null
    }
    return { userId: user.value.id, organizationId }
  })
  const contextKey = computed(() => context.value ? JSON.stringify(context.value) : null)
  const session = createMaterialPresetReadSession(
    () => context.value,
    (id, signal) => materialPresetApi.getAll(id, signal),
    (next) => { state.value = next },
  )
  let mounted = false
  const saving = ref(false)
  const writer = createMaterialWriteSession(
    () => mounted ? contextKey.value : null,
    session.load,
    (value) => { saving.value = value },
    materialPresetCatalogWriteError,
  )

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
      if (event.type === 'material.preset.changed') {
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

  onMounted(() => {
    mounted = true
    if (context.value) void session.load()
  })

  onScopeDispose(() => {
    mounted = false
    writer.invalidate()
    session.invalidate()
  })

  async function create(payload: MaterialPresetCatalogWritePayload) {
    let id: number | null = null
    const result = await write(async (org) => {
      id = (await materialPresetApi.create(org, payload)).id
    })
    return { result, id: result.status === 'success' ? id : null }
  }

  return {
    state,
    contextKey,
    frontendOnly,
    saving,
    reload: session.load,
    create,
    update: (presetId: number, payload: MaterialPresetCatalogWritePayload) =>
      write(org => materialPresetApi.update(org, presetId, payload)),
    archive: (presetId: number, revision: number) =>
      write(org => materialPresetApi.archive(org, presetId, revision)),
  }
}
