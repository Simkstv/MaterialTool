import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import { createSharedComposable } from '@vueuse/core'
import { toast } from 'vue-sonner'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useDemoInbox } from '@/composables/useDemoInbox'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { usePermissions } from '@/composables/usePermissions'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { getModulePath } from '@/lib/accessMap'
import { formatActionApiError } from '@/lib/actionsApiModel'
import {
  countDueNow,
  createActionTasksSession,
  emptyActionTasksState,
  type ActionTasksContext,
  type ActionTasksState,
} from '@/lib/actionTasks'
import { isValidRealtimeId, type RealtimeEventType } from '@/lib/realtimeEvents'
import { actionTasksApi } from '@/services/actionTasksApi'

const TASKS_ROUTE = '/tasks'

/** Alles, woraus der Server die automatischen Aufgaben ableitet */
export const TASK_REFRESH_EVENTS: ReadonlySet<RealtimeEventType> = new Set<RealtimeEventType>([
  'action.created',
  'action.updated',
  'action.archived',
  'action.workgroup.changed',
  'action.task.changed',
  'planner.block.created',
  'planner.block.updated',
  'planner.block.moved',
  'planner.block.archived',
  'planner.day.changed',
  'cookbook.recipe.changed',
  'cookbook.shopping.changed',
  'organization.modules.changed',
])
export const TASK_REFRESH_DELAY_MS = 400

/** Ein Stand für alle Ansichten, damit Navigation, Kopf und Liste nur einmal laden. */
const useSharedActionTasks = createSharedComposable(() => {
  const { user, activeOrganization, frontendOnly } = useCurrentUser()
  const { canAccessRoute } = usePermissions()
  const { isNavigationEnabled } = useOrganizationModules()
  const demoInbox = import.meta.dev && frontendOnly ? useDemoInbox() : null

  const context = computed<ActionTasksContext | null>(() => {
    const organizationId = activeOrganization.value?.id
    return !demoInbox && user.value.id && organizationId
      && canAccessRoute(TASKS_ROUTE) && isNavigationEnabled(getModulePath(TASKS_ROUTE))
      ? { userId: user.value.id, organizationId }
      : null
  })

  const liveState = ref(emptyActionTasksState())
  const session = createActionTasksSession(
    () => context.value,
    actionTasksApi,
    (next) => { liveState.value = next },
  )
  const state = computed<ActionTasksState>(() => demoInbox
    // Wie im Backend: Die Rückgabe steht hier erst nach dem Ende der Aktion
    ? { status: 'ready', items: demoInbox.tasks.value.filter(task => task.taskKey !== 'return' || task.status !== 'later'), error: '' }
    : liveState.value)

  let active = false
  let refreshTimer: ReturnType<typeof setTimeout> | undefined

  async function refresh() {
    active = true
    if (context.value) await session.refresh()
  }

  async function reload() {
    if (context.value) await session.load()
  }

  // Ein Zug im Planer löst mehrere Ereignisse aus; einmal laden genügt.
  function scheduleReload() {
    clearTimeout(refreshTimer)
    refreshTimer = setTimeout(() => void reload(), TASK_REFRESH_DELAY_MS)
  }

  watch(
    () => context.value && `${context.value.userId}:${context.value.organizationId}`,
    () => {
      clearTimeout(refreshTimer)
      session.invalidate()
      if (active) void reload()
    },
    { flush: 'sync' },
  )

  useRealtimeEvents({
    target: computed(() => {
      const organizationId = context.value?.organizationId
      return isValidRealtimeId(organizationId) ? { organizationId } : null
    }),
    // Auch eigene Änderungen an einer Aktion erledigen Aufgaben
    ignoreSelf: false,
    onEvent(event) {
      if (TASK_REFRESH_EVENTS.has(event.type)) scheduleReload()
    },
    onReconnect: scheduleReload,
  })

  onScopeDispose(() => {
    clearTimeout(refreshTimer)
    session.invalidate()
  })

  async function setDone(id: string, done: boolean) {
    if (demoInbox) return demoInbox.setTaskDone(id, done)
    try {
      await session.setDone(id, done)
    }
    catch (error) {
      toast.error(formatActionApiError(error, 'Die Aufgabe konnte nicht gespeichert werden.'))
    }
  }

  return {
    state,
    /** Eigene Aufgaben, die jetzt dran sind */
    dueNowCount: computed(() => countDueNow(state.value.items)),
    refresh,
    reload,
    setDone,
  }
})

/** Aufgaben aus allen Aktionen der aktiven Organisation. */
export function useActionTasks() {
  const tasks = useSharedActionTasks()
  onMounted(tasks.refresh)
  return tasks
}
