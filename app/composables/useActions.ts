import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { actionApi } from '@/services/actionApi'
import type { ActionColorKey, ActionIconKey } from '@/lib/actionAppearance'
import {
  buildActionStickersUpdatePayload,
  createActionListReadSession,
  emptyActionListState,
  formatActionApiError,
  mapActionDetail,
  mapActionSummary,
  toActionItem,
  validateActionWritePayload,
  type ActionDetailApiDto,
  type ActionStickerApiDto,
  type ActionSummaryApiDto,
  type ActionWritePayload,
} from '@/lib/actionsApiModel'
import { isValidRealtimeId, mergeActionSummaryEvent } from '@/lib/realtimeEvents'

export type ActionMutationResult<T = void> =
  | { status: 'success', data: T }
  | { status: 'error', error: string }
  | { status: 'stale' }

export function useActions() {
  const { user, activeOrganization, frontendOnly } = useCurrentUser()
  const { isModuleEnabled } = useOrganizationModules()

  const context = computed(() => {
    const organizationId = activeOrganization.value?.id
    if (frontendOnly || !user.value.id || !organizationId || !isModuleEnabled('actions')) {
      return null
    }
    return { userId: user.value.id, organizationId }
  })

  const contextKey = computed(() => (context.value ? JSON.stringify(context.value) : null))
  const state = ref(emptyActionListState())
  const saving = ref(false)
  let mounted = false

  const session = createActionListReadSession(
    () => context.value,
    actionApi.getAll,
    (next) => {
      state.value = next
    },
  )

  const actionItems = computed(() => state.value.items.map(toActionItem))

  const realtimeTarget = computed(() => {
    const active = context.value
    if (!active || !isValidRealtimeId(active.organizationId)) return null
    return { organizationId: active.organizationId }
  })

  const { status: realtimeStatus } = useRealtimeEvents({
    target: realtimeTarget,
    onEvent(event) {
      if (state.value.status !== 'ready') return
      const nextItems = mergeActionSummaryEvent(
        state.value.items,
        event,
        (payload, orgId) => {
          try {
            return mapActionSummary(payload, orgId)
          }
          catch {
            return null
          }
        },
      )
      if (nextItems !== state.value.items) {
        state.value = { ...state.value, items: nextItems }
      }
    },
    onReconnect() {
      if (mounted && context.value) {
        void session.load()
      }
    },
  })

  watch(
    contextKey,
    () => {
      session.invalidate()
      if (mounted && context.value) {
        void session.load()
      }
    },
    { flush: 'sync' },
  )

  onMounted(() => {
    mounted = true
    if (context.value) {
      void session.load()
    }
  })

  onScopeDispose(() => {
    mounted = false
    session.invalidate()
  })

  function toSummary(detail: ActionDetailApiDto): ActionSummaryApiDto {
    return {
      id: detail.id,
      organizationId: detail.organizationId,
      title: detail.title,
      startDate: detail.startDate,
      endDate: detail.endDate,
      scope: detail.scope,
      icon: detail.icon,
      color: detail.color,
      stickers: detail.stickers,
      locationName: detail.locationName,
      locationAddress: detail.locationAddress,
      locationLat: detail.locationLat,
      locationLon: detail.locationLon,
      participantsCount: detail.participantsCount,
      helpersCount: detail.helpersCount,
      participantsLabel: detail.participantsLabel,
      hasContent: detail.hasContent,
      revision: detail.revision,
      createdAt: detail.createdAt,
      updatedAt: detail.updatedAt,
    }
  }

  async function createAction(payload: ActionWritePayload): Promise<ActionMutationResult<ActionDetailApiDto>> {
    const active = context.value
    if (!active) return { status: 'stale' }
    const validationError = validateActionWritePayload(payload, false)
    if (validationError) return { status: 'error', error: validationError }

    const capturedKey = contextKey.value
    saving.value = true
    try {
      const created = await actionApi.create(active.organizationId, payload)
      if (!mounted || contextKey.value !== capturedKey) return { status: 'stale' }
      state.value = {
        ...state.value,
        status: 'ready',
        items: [...state.value.items, toSummary(created)].sort((a, b) => a.startDate.localeCompare(b.startDate)),
      }
      return { status: 'success', data: created }
    }
    catch (error) {
      if (!mounted || contextKey.value !== capturedKey) return { status: 'stale' }
      return { status: 'error', error: formatActionApiError(error, 'Die Aktion konnte nicht erstellt werden.') }
    }
    finally {
      if (contextKey.value === capturedKey) saving.value = false
    }
  }

  async function updateAction(
    actionId: string,
    payload: ActionWritePayload,
  ): Promise<ActionMutationResult<ActionDetailApiDto>> {
    const active = context.value
    if (!active) return { status: 'stale' }
    const validationError = validateActionWritePayload(payload, true)
    if (validationError) return { status: 'error', error: validationError }

    const capturedKey = contextKey.value
    saving.value = true
    try {
      const updated = await actionApi.update(active.organizationId, actionId, payload)
      if (!mounted || contextKey.value !== capturedKey) return { status: 'stale' }
      const summary = toSummary(updated)
      state.value = {
        ...state.value,
        items: state.value.items
          .map(item => (item.id === actionId ? summary : item))
          .sort((a, b) => a.startDate.localeCompare(b.startDate)),
      }
      return { status: 'success', data: updated }
    }
    catch (error) {
      if (!mounted || contextKey.value !== capturedKey) return { status: 'stale' }
      return { status: 'error', error: formatActionApiError(error, 'Die Aktion konnte nicht gespeichert werden.') }
    }
    finally {
      if (contextKey.value === capturedKey) saving.value = false
    }
  }

  async function archiveAction(actionId: string, revision: number): Promise<ActionMutationResult<void>> {
    const active = context.value
    if (!active) return { status: 'stale' }

    const capturedKey = contextKey.value
    saving.value = true
    try {
      await actionApi.archive(active.organizationId, actionId, revision)
      if (!mounted || contextKey.value !== capturedKey) return { status: 'stale' }
      state.value = {
        ...state.value,
        items: state.value.items.filter(item => item.id !== actionId),
      }
      return { status: 'success', data: undefined }
    }
    catch (error) {
      if (!mounted || contextKey.value !== capturedKey) return { status: 'stale' }
      return { status: 'error', error: formatActionApiError(error, 'Die Aktion konnte nicht archiviert werden.') }
    }
    finally {
      if (contextKey.value === capturedKey) saving.value = false
    }
  }

  async function saveActionStickers(
    actionId: string,
    stickers: readonly ActionStickerApiDto[],
    appearance?: { icon?: ActionIconKey, color?: ActionColorKey },
  ): Promise<ActionMutationResult<ActionDetailApiDto>> {
    const active = context.value
    if (!active) return { status: 'stale' }

    const capturedKey = contextKey.value
    saving.value = true
    try {
      const rawDetail = await actionApi.getById(active.organizationId, actionId)
      if (!mounted || contextKey.value !== capturedKey) return { status: 'stale' }
      const detail = mapActionDetail(rawDetail, active.organizationId, actionId)
      const payload = buildActionStickersUpdatePayload(detail, stickers, appearance)
      const validationError = validateActionWritePayload(payload, true)
      if (validationError) return { status: 'error', error: validationError }

      const updated = await actionApi.update(active.organizationId, actionId, payload)
      if (!mounted || contextKey.value !== capturedKey) return { status: 'stale' }
      const summary = toSummary(updated)
      state.value = {
        ...state.value,
        items: state.value.items
          .map(item => (item.id === actionId ? summary : item))
          .sort((a, b) => a.startDate.localeCompare(b.startDate)),
      }
      return { status: 'success', data: updated }
    }
    catch (error) {
      if (!mounted || contextKey.value !== capturedKey) return { status: 'stale' }
      return { status: 'error', error: formatActionApiError(error, 'Die Kartengestaltung (Hintergrund, Symbol und Sticker) konnte nicht gespeichert werden. Bitte versuche es erneut.') }
    }
    finally {
      if (contextKey.value === capturedKey) saving.value = false
    }
  }

  return {
    frontendOnly,
    context,
    contextKey,
    state,
    actionItems,
    saving,
    realtimeStatus,
    reload: session.load,
    createAction,
    updateAction,
    archiveAction,
    saveActionStickers,
  }
}
