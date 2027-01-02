import { computed, inject, markRaw, onBeforeUnmount, onMounted, onScopeDispose, provide, ref, watch, type InjectionKey, type Ref } from 'vue'
import { toast } from 'vue-sonner'
import TaskDoneToast from '@/components/aktionen/TaskDoneToast.vue'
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
  isVisibleTask,
  listActionTaskSuccesses,
  type ActionTask,
  type ActionTasksState,
} from '@/lib/actionTasks'
import { prefersReducedMotion } from '@/lib/celebrationEffects'
import { berlinCalendarDate } from '@/lib/format'
import { findMissedCelebration, findTaskCelebration, type TaskCelebration, type TaskSnapshot } from '@/lib/taskCelebration'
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
  /** Wer nur mitliest, bekommt keine Feiern und Erfolgskarten */
  isReadOnly: Ref<boolean>
  onTaskCreated?: () => void
}

const CELEBRATION_TOAST_MS = 5500
/** Erst die Seite zeigen, dann eine verpasste Feier nachholen */
const MISSED_CELEBRATION_DELAY_MS = 800
/** Erst muss der Aufgaben-Drawer zu sein, sonst holt er sich beim Schließen den Fokus zurück. */
export const TASK_TARGET_DELAY_MS = 300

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
    ? { status: 'ready', items: demoInbox.tasks.value.filter(task => task.actionId === actionId.value && isVisibleTask(task)), error: '' }
    : { ...liveState.value, items: liveState.value.items.filter(isVisibleTask) })
  const groups = computed(() => groupActionTasksByWorkgroup(state.value.items))
  /** Der Ring zählt erst weiter, wenn der Sticker bei ihm ankommt. */
  const heldDoneCount = ref<number | null>(null)
  const counts = computed(() => {
    const current = countActionTasks(state.value.items)
    return heldDoneCount.value === null ? current : { ...current, done: Math.min(heldDoneCount.value, current.total) }
  })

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

  async function addTask(title: string, workgroup?: { id: string, name: string }) {
    if (demoInbox) return demoInbox.addCustomTask(actionId.value, options.actionTitle.value, title, workgroup)
    const created = await save(
      (organizationId, id) => actionApi.createTask(organizationId, id, { title, isDone: false, dueDate: null, ...(workgroup && { workgroupId: workgroup.id }) }),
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
    const saving = demoInbox ? demoInbox.setTaskDone(task.id, done) : session.setDone(task.id, done)
    if (done) {
      undoActions.set(task.id, async () => {
        // Solange das Häkchen noch gespeichert wird, nimmt die Sitzung keine Änderung an.
        await Promise.resolve(saving).catch(() => {})
        await setDone(task, false)
      })
    }
    else {
      undoActions.delete(task.id)
    }
    try {
      await saving
    }
    catch (error) {
      toast.error(formatActionApiError(error, 'Die Aufgabe konnte nicht gespeichert werden.'))
    }
  }

  /** Von Hand abgehakte Aufgaben lassen sich aus dem Hinweis heraus wieder öffnen. */
  const undoActions = new Map<string, () => Promise<unknown>>()

  function saveAutoStatus(taskKey: string, status: 'done' | 'open' | 'not_needed' | null) {
    return save(
      (organizationId, id) => actionApi.setAutoTaskStatus(organizationId, id, taskKey, status),
      'Die Aufgabe konnte nicht gespeichert werden.',
    )
  }

  function findAutoTask(taskKey: string) {
    return state.value.items.find(task => task.taskKey === taskKey)
  }

  /** Von Hand abhaken oder wieder öffnen; geht dem vor, was sich aus den Daten ergibt. */
  async function setAutoDone(taskKey: string, done: boolean) {
    const task = findAutoTask(taskKey)
    if (!task) return
    if (done) undoActions.set(task.id, () => setAutoDone(taskKey, false))
    else undoActions.delete(task.id)
    if (demoInbox) return demoInbox.setTaskDone(task.id, done)
    await saveAutoStatus(taskKey, done ? 'done' : 'open')
  }

  function handleTaskDone(task: ActionTask, done: boolean) {
    return task.taskKey ? setAutoDone(task.taskKey, done) : setDone(task, done)
  }

  /** Das System entscheidet wieder selbst, ob die Aufgabe erledigt ist. */
  async function setAutomatic(task: ActionTask) {
    if (!task.taskKey) return
    undoActions.delete(task.id)
    if (demoInbox) return demoInbox.setTaskDone(task.id, task.status !== 'done')
    await saveAutoStatus(task.taskKey, null)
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

  const successes = computed(() => state.value.status === 'ready' && options.dates.value && !hasStarted.value && !options.isReadOnly.value
    ? listActionTaskSuccesses(state.value.items, options.actionTitle.value)
    : [])
  /** Wie `isReady` im Backend, aber sofort nach jedem Häkchen; `null`, solange die Aufgaben noch laden. */
  const isActionReady = computed(() => {
    if (state.value.status !== 'ready') return null
    // Ab dem ersten Tag ist die Planung vorbei, offen sind dann höchstens selbst angelegte Aufgaben.
    if (hasStarted.value) return state.value.items.every(task => task.kind === 'auto' || task.status === 'done')
    return listActionTaskSuccesses(state.value.items, options.actionTitle.value).some(entry => entry.key === 'action')
  })
  const dismissedSuccesses = useScopedFeatureStorage<string[]>('action-success-dismissed', () => [])
  const dismissKey = (key: string) => `${actionId.value}:${key}`
  const isDismissed = (key: string) => dismissedSuccesses.value.includes(dismissKey(key))

  /** Ist die ganze Aktion bereit, tritt das an die Stelle der einzelnen AKs. */
  const success = computed(() => {
    const [first] = successes.value
    if (first?.key === 'action') return isDismissed(first.key) ? null : first
    return successes.value.find(entry => !isDismissed(entry.key)) ?? null
  })

  function dismissSuccess(...keys: string[]) {
    dismissedSuccesses.value = [...new Set([...dismissedSuccesses.value, ...keys.map(dismissKey)])]
  }

  // Ist wieder etwas offen, darf die Karte beim nächsten Mal erneut erscheinen.
  watch(successes, (current) => {
    // Ohne Daten der Aktion steht noch nicht fest, was startklar ist.
    if (state.value.status !== 'ready' || !options.dates.value) return
    const ready = new Set(current.map(entry => dismissKey(entry.key)))
    const kept = dismissedSuccesses.value.filter(key => !key.startsWith(dismissKey('')) || ready.has(key))
    if (kept.length !== dismissedSuccesses.value.length) dismissedSuccesses.value = kept
  })

  /** Titel der Feier, sobald die ganze Aktion startklar ist */
  const readyCelebration = ref<string | null>(null)
  let activeCelebration: { taskIds: string[], toastId?: string | number } | null = null
  let snapshot: (TaskSnapshot & { key: string }) | null = null

  function endCelebration() {
    if (activeCelebration?.toastId !== undefined) toast.dismiss(activeCelebration.toastId)
    activeCelebration = null
    heldDoneCount.value = null
    readyCelebration.value = null
  }

  function celebrate(celebration: TaskCelebration, previousDoneCount: number) {
    endCelebration()
    const { level, title, detail, taskIds, successKeys } = celebration
    // Wer die Feier sieht, braucht die Karte mit derselben Meldung nicht mehr.
    if (successKeys.length > 0) dismissSuccess(...successKeys)
    if (level === 'action') {
      activeCelebration = { taskIds }
      readyCelebration.value = title
      return
    }

    const undo = taskIds.length === 1 ? undoActions.get(taskIds[0]!) : undefined
    const current: NonNullable<typeof activeCelebration> = { taskIds }
    activeCelebration = current
    if (level === 'task' && !prefersReducedMotion()) heldDoneCount.value = previousDoneCount
    current.toastId = toast.custom(markRaw(TaskDoneToast), {
      duration: CELEBRATION_TOAST_MS,
      componentProps: {
        level,
        title,
        detail,
        undo: undo && (() => void undo()),
        onLanded: () => { if (activeCelebration === current) heldDoneCount.value = null },
      },
    })
  }

  /** Aktion, für die Verpasstes schon nachgeholt ist */
  let caughtUpKey: string | null = null
  let missedTimer: ReturnType<typeof setTimeout> | undefined

  /** Verpasstes wird pro Öffnen der Aktion nur einmal geprüft, sobald alles geladen ist. */
  function scheduleMissedCelebration() {
    clearTimeout(missedTimer)
    if (!mounted || !snapshot || !options.dates.value || snapshot.key === caughtUpKey) return
    missedTimer = setTimeout(() => {
      if (!snapshot) return
      caughtUpKey = snapshot.key
      const missed = activeCelebration ? null : findMissedCelebration(snapshot, isDismissed)
      if (missed) celebrate(missed, countActionTasks(snapshot.tasks).done)
    }, MISSED_CELEBRATION_DELAY_MS)
  }

  // Die gemerkten Erfolge liegen im Browser und sind erst nach dem Einhängen gelesen.
  onMounted(scheduleMissedCelebration)

  // Erledigtes wird nur gefeiert, wenn es sich bei geöffneter Aktion ändert, nicht beim ersten geladenen Stand.
  watch([state, successes], () => {
    if (!import.meta.client) return
    if (state.value.status !== 'ready') {
      snapshot = null
      clearTimeout(missedTimer)
      endCelebration()
      return
    }
    const previous = snapshot
    const next = { key: `${context.value?.organizationId ?? ''}:${actionId.value}`, tasks: state.value.items, successes: successes.value }
    snapshot = next
    scheduleMissedCelebration()
    if (previous?.key !== next.key) return endCelebration()

    const doneIds = new Set(next.tasks.filter(task => task.status === 'done').map(task => task.id))
    if (activeCelebration?.taskIds.some(id => !doneIds.has(id))) endCelebration()
    const celebration = findTaskCelebration(previous, next)
    if (celebration && !options.isReadOnly.value) celebrate(celebration, countActionTasks(previous.tasks).done)
  }, { immediate: true })

  onScopeDispose(() => {
    clearTimeout(missedTimer)
    endCelebration()
  })

  /** Aufgabe, deren genaue Stelle der geöffnete Tab noch zeigen soll */
  const taskTarget = ref<string | null>(null)

  return {
    taskTarget,
    readyCelebration,
    state,
    groups,
    counts,
    success,
    isActionReady,
    isOver,
    materialTask: computed(() => findAutoTask('material')),
    returnTask: computed(() => findAutoTask('return')),
    openTask: options.openTask,
    reload,
    addTask,
    removeTask,
    setDone,
    setAutoDone,
    handleTaskDone,
    setAutomatic,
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

/** Zeigt im Tab die genaue Stelle einer angeklickten Aufgabe, sobald dessen Daten da sind. */
export function useTaskTarget(taskKeys: readonly string[], isReady: () => boolean, show: (taskKey: string) => void) {
  const { taskTarget } = useActionTaskList()
  const ownTarget = () => taskTarget.value && taskKeys.includes(taskTarget.value) ? taskTarget.value : null
  let timer: ReturnType<typeof setTimeout> | undefined

  onMounted(() => {
    watch(() => isReady() ? ownTarget() : null, (taskKey) => {
      if (!taskKey) return
      taskTarget.value = null
      clearTimeout(timer)
      timer = setTimeout(() => show(taskKey), TASK_TARGET_DELAY_MS)
    }, { immediate: true })
  })

  onBeforeUnmount(() => {
    clearTimeout(timer)
    if (ownTarget()) taskTarget.value = null
  })
}
