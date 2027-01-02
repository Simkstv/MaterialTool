import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import { TASK_REFRESH_DELAY_MS, TASK_REFRESH_EVENTS } from '@/composables/useActionTasks'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { useRecentActions } from '@/composables/useRecentActions'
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
  toActionSummary,
  validateActionWritePayload,
  type ActionDetailApiDto,
  type ActionStickerApiDto,
  type ActionSummaryApiDto,
  type ActionWritePayload,
} from '@/lib/actionsApiModel'
import { affectsOwnActionAssignment, isValidRealtimeId, mergeActionSummaryEvent } from '@/lib/realtimeEvents'

export type ActionMutationResult<T = void> =
  | { status: 'success', data: T }
  | { status: 'error', error: string }
  | { status: 'stale' }

const ACTION_SUMMARY_EVENTS: ReadonlySet<string> = new Set(['action.created', 'action.updated', 'action.archived'])

/** Aktion aus der zuletzt geladenen Übersicht, um die Detailseite ohne Platzhalter zu öffnen */
export function useCachedActionSummary() {
  const { user, activeOrganization } = useCurrentUser()
  const listCache = useState<{ contextKey: string, items: ActionSummaryApiDto[] } | null>('actions-list-cache', () => null)

  return (actionId: string): ActionSummaryApiDto | undefined => {
    const key = JSON.stringify({ userId: user.value.id, organizationId: activeOrganization.value?.id })
    if (!import.meta.client || listCache.value?.contextKey !== key) return undefined
    return listCache.value.items.find(item => item.id === actionId && item.canAccess !== false)
  }
}

export function useActions() {
  const { user, activeOrganization, frontendOnly } = useCurrentUser()
  const { isModuleEnabled } = useOrganizationModules()
  const { pruneRecentActions } = useRecentActions()

  const context = computed(() => {
    const organizationId = activeOrganization.value?.id
    if (frontendOnly || !user.value.id || !organizationId || !isModuleEnabled('actions')) {
      return null
    }
    return { userId: user.value.id, organizationId }
  })

  const contextKey = computed(() => (context.value ? JSON.stringify(context.value) : null))
  const listCache = useState<{ contextKey: string, items: ActionSummaryApiDto[] } | null>(
    'actions-list-cache',
    () => null,
  )

  function getMatchingCache(key: string | null): ActionSummaryApiDto[] | null {
    if (!import.meta.client || !key || !listCache.value) return null
    return listCache.value.contextKey === key ? listCache.value.items : null
  }

  function updateState(next: ReturnType<typeof emptyActionListState>, key: string | null = contextKey.value) {
    state.value = next
    if (import.meta.client && next.status === 'ready' && key) {
      listCache.value = { contextKey: key, items: next.items }
      if (!frontendOnly && key === contextKey.value) {
        pruneRecentActions(new Set(next.items.filter(item => item.canAccess !== false).map(item => item.id)))
      }
    }
  }

  const initialCachedItems = getMatchingCache(contextKey.value)
  const state = ref(
    initialCachedItems
      ? { status: 'ready' as const, items: initialCachedItems, error: '' }
      : emptyActionListState(),
  )
  const saving = ref(false)
  let mounted = false
  let preserveStateOnSessionEvent = false
  let backgroundLoadToken = 0

  const session = createActionListReadSession(
    () => context.value,
    actionApi.getAll,
    (next) => {
      if (preserveStateOnSessionEvent && next.status !== 'ready') {
        return
      }
      updateState(next)
    },
  )

  function loadInBackground() {
    const token = ++backgroundLoadToken
    preserveStateOnSessionEvent = true
    void session.load().finally(() => {
      if (token === backgroundLoadToken) {
        preserveStateOnSessionEvent = false
      }
    })
  }

  let refreshTimer: ReturnType<typeof setTimeout> | undefined

  /** Erledigte oder neue Aufgaben ändern, ob eine Aktion noch „In Planung“ ist. Mehrere Ereignisse laden einmal. */
  function scheduleBackgroundLoad() {
    clearTimeout(refreshTimer)
    refreshTimer = setTimeout(() => {
      if (mounted && context.value && state.value.status === 'ready') loadInBackground()
    }, TASK_REFRESH_DELAY_MS)
  }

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
        user.value.id,
      )
      if (nextItems !== state.value.items) {
        updateState({ ...state.value, items: nextItems })
      }
      if (mounted && context.value && affectsOwnActionAssignment(event, user.value.id)) {
        loadInBackground()
      }
      // Was die Aktion selbst ändert, steht schon im Ereignis.
      else if (TASK_REFRESH_EVENTS.has(event.type) && !ACTION_SUMMARY_EVENTS.has(event.type)) {
        scheduleBackgroundLoad()
      }
    },
    onReconnect() {
      if (mounted && context.value) {
        if (state.value.status === 'ready') {
          loadInBackground()
        }
        else {
          void session.load()
        }
      }
    },
  })

  watch(
    contextKey,
    (nextKey, prevKey) => {
      if (nextKey !== prevKey) {
        listCache.value = null
      }
      backgroundLoadToken++
      preserveStateOnSessionEvent = false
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
      if (getMatchingCache(contextKey.value)) {
        loadInBackground()
      }
      else {
        void session.load()
      }
    }
  })

  onScopeDispose(() => {
    mounted = false
    clearTimeout(refreshTimer)
    preserveStateOnSessionEvent = true
    session.invalidate()
    preserveStateOnSessionEvent = false
  })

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
      updateState({
        ...state.value,
        status: 'ready',
        items: [...state.value.items, toActionSummary(created)].sort((a, b) => a.startDate.localeCompare(b.startDate)),
      }, capturedKey)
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
      const summary = toActionSummary(updated)
      updateState({
        ...state.value,
        items: state.value.items
          .map(item => (item.id === actionId ? summary : item))
          .sort((a, b) => a.startDate.localeCompare(b.startDate)),
      }, capturedKey)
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
      updateState({
        ...state.value,
        items: state.value.items.filter(item => item.id !== actionId),
      }, capturedKey)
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
      const summary = toActionSummary(updated)
      updateState({
        ...state.value,
        items: state.value.items
          .map(item => (item.id === actionId ? summary : item))
          .sort((a, b) => a.startDate.localeCompare(b.startDate)),
      }, capturedKey)
      return { status: 'success', data: updated }
    }
    catch (error) {
      if (!mounted || contextKey.value !== capturedKey) return { status: 'stale' }
      return { status: 'error', error: formatActionApiError(error, 'Die Kartengestaltung (Hintergrund und Sticker) konnte nicht gespeichert werden. Bitte versuche es erneut.') }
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
