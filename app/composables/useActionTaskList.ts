import { computed, inject, onMounted, onScopeDispose, provide, ref, watch, type InjectionKey, type Ref } from 'vue'
import { toast } from 'vue-sonner'
import { TASK_REFRESH_DELAY_MS, TASK_REFRESH_EVENTS } from '@/composables/useActionTasks'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useDemoInbox } from '@/composables/useDemoInbox'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { useScopedFeatureStorage } from '@/composables/useScopedFeatureState'
import { formatActionApiError } from '@/lib/actionsApiModel'
import {
  countActionTasks,
  createActionTasksSession,
  emptyActionTasksState,
  groupActionTasksByWorkgroup,
  listActionTaskSuccesses,
  type ActionTask,
  type ActionTasksState,
} from '@/lib/actionTasks'
import { berlinCalendarDate } from '@/lib/format'
import { actionApi } from '@/services/actionApi'
import { singleActionTasksSource } from '@/services/actionTasksApi'

interface ActionTaskListOptions {
  actionId: Ref<string>
  actionTitle: Ref<string>
  dates: Ref<{ startDate: string, endDate: string } | null>
  /** `null`, solange die Aktion nicht aus dem Backend geladen werden kann */
  context: Ref<{ userId: string, organizationId: string, actionId: string } | null>
  /** Eine Aufgabe anklicken führt dorthin, wo man sie erledigt */
  openTask: (task: ActionTask) => void
  onTaskCreated?: () => void
}

function createActionTaskList(options: ActionTaskListOptions) {
  const { frontendOnly } = useCurrentUser()
  const demoInbox = import.meta.dev && frontendOnly ? useDemoInbox() : null
  const { actionId, context } = options

  const liveState = ref(emptyActionTasksState())
  const session = createActionTasksSession(
    () => context.value,
    singleActionTasksSource(() => actionId.value),
    (next) => { liveState.value = next },
  )
  const state = computed<ActionTasksState>(() => demoInbox
    ? { status: 'ready', items: demoInbox.tasks.value.filter(task => task.actionId === actionId.value), error: '' }
    : liveState.value)
  const groups = computed(() => groupActionTasksByWorkgroup(state.value.items))
  const counts = computed(() => countActionTasks(state.value.items))

  let mounted = false
  let refreshTimer: ReturnType<typeof setTimeout> | undefined

  async function reload() {
    if (mounted && context.value) await session.load()
  }

  // Ein Zug im Planer löst mehrere Ereignisse aus; einmal laden genügt.
  function scheduleReload() {
    clearTimeout(refreshTimer)
    refreshTimer = setTimeout(() => void reload(), TASK_REFRESH_DELAY_MS)
  }

  watch(() => JSON.stringify(context.value), () => {
    clearTimeout(refreshTimer)
    session.invalidate()
    void reload()
  }, { flush: 'sync' })

  onMounted(() => {
    mounted = true
    void reload()
  })

  onScopeDispose(() => {
    mounted = false
    clearTimeout(refreshTimer)
    session.invalidate()
  })

  useRealtimeEvents({
    target: computed(() => context.value && { organizationId: context.value.organizationId }),
    // Auch eigene Änderungen an der Aktion erledigen Aufgaben
    ignoreSelf: false,
    onEvent(event) {
      if (TASK_REFRESH_EVENTS.has(event.type) && (!event.actionId || event.actionId === actionId.value)) scheduleReload()
    },
    onReconnect: scheduleReload,
  })

  /** Speichert und lädt danach den Stand des Servers; `false`, wenn das nicht geklappt hat. */
  async function save(
    operation: (organizationId: string, actionId: string) => Promise<unknown>,
    errorMessage: string,
  ): Promise<boolean> {
    const current = context.value
    if (!current) return false
    try {
      await operation(current.organizationId, current.actionId)
      return true
    }
    catch (error) {
      toast.error(formatActionApiError(error, errorMessage))
      return false
    }
    finally {
      if (context.value?.actionId === current.actionId) await reload()
    }
  }

  async function addTask(title: string) {
    if (demoInbox) return demoInbox.addCustomTask(actionId.value, options.actionTitle.value, title)
    const created = await save(
      (organizationId, id) => actionApi.createTask(organizationId, id, { title, isDone: false, dueDate: null }),
      'Aufgabe konnte nicht erstellt werden.',
    )
    if (created) options.onTaskCreated?.()
  }

  async function removeTask(task: ActionTask) {
    if (demoInbox) return demoInbox.removeTask(task.id)
    await save(
      (organizationId, id) => actionApi.archiveTask(organizationId, id, task.id.replace('custom:', ''), task.revision ?? 0),
      'Aufgabe konnte nicht gelöscht werden.',
    )
  }

  /** Eigene Aufgabe abhaken */
  async function setDone(task: ActionTask, done: boolean) {
    if (demoInbox) return demoInbox.setTaskDone(task.id, done)
    try {
      await session.setDone(task.id, done)
    }
    catch (error) {
      toast.error(formatActionApiError(error, 'Die Aufgabe konnte nicht gespeichert werden.'))
    }
  }

  function saveAutoStatus(taskKey: string, status: 'done' | 'not_needed' | null) {
    return save(
      (organizationId, id) => actionApi.setAutoTaskStatus(organizationId, id, taskKey, status),
      'Die Aufgabe konnte nicht gespeichert werden.',
    )
  }

  function findAutoTask(taskKey: string) {
    return state.value.items.find(task => task.taskKey === taskKey)
  }

  /** Nur für Aufgaben, die jemand von Hand abhakt, z. B. die Materialliste */
  async function setAutoDone(taskKey: 'material' | 'return', done: boolean) {
    const task = findAutoTask(taskKey)
    if (!task) return
    if (demoInbox) return demoInbox.setTaskDone(task.id, done)
    await saveAutoStatus(taskKey, done ? 'done' : null)
  }

  /** Blendet die Aufgabe für alle aus. */
  async function setNotNeeded(task: ActionTask) {
    const taskKey = task.taskKey
    if (!taskKey) return
    const startedFor = actionId.value
    let undo: () => unknown
    if (demoInbox) {
      const index = demoInbox.tasks.value.findIndex(entry => entry.id === task.id)
      demoInbox.removeTask(task.id)
      undo = () => demoInbox.restoreTask(task, index)
    }
    else {
      if (!await saveAutoStatus(taskKey, 'not_needed')) return
      undo = () => actionId.value === startedFor && saveAutoStatus(taskKey, null)
    }
    toast(`„${task.title}“ ist nicht nötig`, { action: { label: 'Rückgängig', onClick: () => void undo() } })
  }

  const today = () => berlinCalendarDate().toISOString().slice(0, 10)
  const hasStarted = computed(() => Boolean(options.dates.value && options.dates.value.startDate <= today()))
  const isOver = computed(() => Boolean(options.dates.value && options.dates.value.endDate < today()))

  const successes = computed(() => state.value.status === 'ready' && options.dates.value && !hasStarted.value
    ? listActionTaskSuccesses(state.value.items, options.actionTitle.value)
    : [])
  const dismissedSuccesses = useScopedFeatureStorage<string[]>('action-success-dismissed', () => [])
  const dismissKey = (key: string) => `${actionId.value}:${key}`
  const isDismissed = (key: string) => dismissedSuccesses.value.includes(dismissKey(key))

  /** Ist die ganze Aktion bereit, tritt das an die Stelle der einzelnen AKs. */
  const success = computed(() => {
    const [first] = successes.value
    if (first?.key === 'action') return isDismissed(first.key) ? null : first
    return successes.value.find(entry => !isDismissed(entry.key)) ?? null
  })

  function dismissSuccess(key: string) {
    dismissedSuccesses.value = [...dismissedSuccesses.value, dismissKey(key)]
  }

  // Ist wieder etwas offen, darf die Karte beim nächsten Mal erneut erscheinen.
  watch(successes, (current) => {
    if (state.value.status !== 'ready') return
    const ready = new Set(current.map(entry => dismissKey(entry.key)))
    const kept = dismissedSuccesses.value.filter(key => !key.startsWith(dismissKey('')) || ready.has(key))
    if (kept.length !== dismissedSuccesses.value.length) dismissedSuccesses.value = kept
  })

  return {
    state,
    groups,
    counts,
    success,
    isOver,
    materialTask: computed(() => findAutoTask('material')),
    returnTask: computed(() => findAutoTask('return')),
    openTask: options.openTask,
    reload,
    addTask,
    removeTask,
    setDone,
    setAutoDone,
    setNotNeeded,
    dismissSuccess,
  }
}

const actionTaskListKey: InjectionKey<ReturnType<typeof createActionTaskList>> = Symbol('action-task-list')

/** Einmal je Aktionsseite; Übersicht, Drawer und Materialliste teilen sich den Stand. */
export function provideActionTaskList(options: ActionTaskListOptions) {
  const list = createActionTaskList(options)
  provide(actionTaskListKey, list)
  return list
}

export function useActionTaskList() {
  const list = inject(actionTaskListKey)
  if (!list) throw new Error('useActionTaskList braucht provideActionTaskList in einer übergeordneten Komponente.')
  return list
}
