import { formatDateDe } from '@/lib/format'
import { isInternalPath, isRecord } from '@/lib/news'

export type ActionTaskStatus = 'now' | 'later' | 'done'

/** Aufgabe im Format von `GET /api/organizations/{org}/tasks`. */
export interface ActionTask {
  id: string
  kind: 'auto' | 'custom'
  /** Nur bei automatischen Aufgaben, z. B. `team` oder `recipes` */
  taskKey: string | null
  title: string
  actionId: string
  actionTitle: string
  workgroupId: string | null
  workgroupName: string | null
  isMine: boolean
  status: ActionTaskStatus
  targetDate: string | null
  progress: { current: number, total: number } | null
  progressLabel: string | null
  completedAt: string | null
  link: string
  /** Nur bei eigenen Aufgaben */
  revision: number | null
  canEdit: boolean
  /** Nur eigene Aufgaben: betroffener AK, AK-Leitung und wer sie angelegt hat */
  canDelete: boolean
  /** Automatische Aufgabe, die von Hand anders gesetzt ist, als es sich aus den Daten ergibt */
  isManual: boolean
}

export const ACTION_TASK_SCOPES = [
  { value: 'urgent', label: 'Dringende Aufgaben' },
  { value: 'all', label: 'Alle' },
] as const
export type ActionTaskScope = (typeof ACTION_TASK_SCOPES)[number]['value']

export interface ActionTasksContext {
  userId: string
  organizationId: string
}

export interface ActionTasksState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  items: ActionTask[]
  error: string
}

export interface ActionTasksSource {
  load: (organizationId: string, signal: AbortSignal) => Promise<unknown>
  /** Liefert die neue Versionsnummer der eigenen Aufgabe. */
  setDone: (organizationId: string, task: ActionTask, done: boolean) => Promise<number>
}

export const emptyActionTasksState = (): ActionTasksState => ({ status: 'idle', items: [], error: '' })

const isOptionalString = (value: unknown) => value === null || typeof value === 'string'
const isCount = (value: unknown) => Number.isInteger(value) && (value as number) >= 0

function isProgress(value: unknown): boolean {
  return value === null || (isRecord(value) && isCount(value.current) && isCount(value.total))
}

function parseActionTask(value: unknown): ActionTask {
  if (
    !isRecord(value)
    || typeof value.id !== 'string' || !value.id
    || (value.kind !== 'auto' && value.kind !== 'custom')
    || (value.kind === 'auto' ? typeof value.taskKey !== 'string' : value.taskKey !== null)
    || typeof value.title !== 'string'
    || typeof value.actionId !== 'string' || !value.actionId
    || typeof value.actionTitle !== 'string'
    || !isOptionalString(value.workgroupId)
    || !isOptionalString(value.workgroupName)
    || typeof value.isMine !== 'boolean'
    || (value.status !== 'now' && value.status !== 'later' && value.status !== 'done')
    || (value.targetDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(String(value.targetDate)))
    || !isProgress(value.progress)
    || !isOptionalString(value.progressLabel)
    || (value.completedAt !== null && Number.isNaN(Date.parse(String(value.completedAt))))
    || !isInternalPath(value.link)
    || (value.kind === 'custom' ? !isCount(value.revision) : value.revision !== null)
    || typeof value.canEdit !== 'boolean'
    || typeof value.canDelete !== 'boolean'
    || typeof value.isManual !== 'boolean'
  ) throw new Error('Ungültige Aufgabe in der API-Antwort.')
  return value as unknown as ActionTask
}

export function parseActionTasksResponse(value: unknown, organizationId: string): ActionTask[] {
  if (!isRecord(value) || value.organizationId !== organizationId || !Array.isArray(value.items)) {
    throw new Error('Die Aufgaben passen nicht zur aktiven Organisation.')
  }
  return value.items.map(parseActionTask)
}

/** Dringend ist, was „Jetzt dran“ ist. Für selbst angelegte Aufgaben gibt es diese Einstufung nicht. */
function isUrgentTask(task: ActionTask): boolean {
  return task.kind === 'auto' && task.status === 'now'
}

/** Das Neueste zuerst */
function completedActionTasks(tasks: readonly ActionTask[]): ActionTask[] {
  const completedTime = (task: ActionTask) => task.completedAt ? Date.parse(task.completedAt) : 0
  return tasks.filter(task => task.status === 'done').sort((a, b) => completedTime(b) - completedTime(a))
}

export interface ActionTaskActionGroup {
  actionId: string
  title: string
  open: ActionTask[]
  done: ActionTask[]
  /** Stand aller eigenen Aufgaben der Aktion, unabhängig von der Ansicht */
  counts: { done: number, total: number }
}

/** Der früheste Termin zuerst, Aufgaben ohne Termin am Ende */
function compareTargetDates(a: string | null, b: string | null): number {
  if (a === b) return 0
  if (a === null) return 1
  if (b === null) return -1
  return a < b ? -1 : 1
}

/**
 * Eigene Aufgaben je Aktion, die nächste zuerst. Die Aktion mit der nächsten offenen Aufgabe steht oben,
 * Aktionen ohne offene Aufgaben stehen am Ende. Unter „Dringende Aufgaben“ entfällt alles andere.
 */
export function groupActionTasksByAction(tasks: readonly ActionTask[], scope: ActionTaskScope): ActionTaskActionGroup[] {
  const actions = new Map<string, ActionTask[]>()
  for (const task of tasks) {
    if (!task.isMine) continue
    const entries = actions.get(task.actionId)
    if (entries) entries.push(task)
    else actions.set(task.actionId, [task])
  }
  return [...actions]
    .map(([actionId, entries]) => ({
      actionId,
      title: entries[0]!.actionTitle,
      open: entries
        .filter(task => scope === 'urgent' ? isUrgentTask(task) : task.status !== 'done')
        .sort((a, b) => compareTargetDates(a.targetDate, b.targetDate)),
      done: scope === 'urgent' ? [] : completedActionTasks(entries),
      counts: countActionTasks(entries),
    }))
    .filter(group => group.open.length > 0 || group.done.length > 0)
    .sort((a, b) =>
      Number(a.open.length === 0) - Number(b.open.length === 0)
      || compareTargetDates(a.open[0]?.targetDate ?? null, b.open[0]?.targetDate ?? null)
      || a.title.localeCompare(b.title, 'de'))
}

export interface ActionTaskSection {
  title: string
  tasks: ActionTask[]
}

/** Aufgaben einer einzelnen Aktion: Offenes nach AK, danach eigene Aufgaben ohne AK, Erledigtes extra. */
export function groupActionTasksByWorkgroup(tasks: readonly ActionTask[]): { open: ActionTaskSection[], done: ActionTask[] } {
  const sections = new Map<string, ActionTask[]>()
  const custom: ActionTask[] = []
  for (const task of tasks) {
    if (task.status === 'done') continue
    if (task.kind === 'custom' && !task.workgroupName) {
      custom.push(task)
      continue
    }
    const title = task.workgroupName ?? 'AK Leitung'
    sections.set(title, [...(sections.get(title) ?? []), task])
  }
  const open = [...sections].map(([title, entries]) => ({ title, tasks: entries }))
  if (custom.length > 0) open.push({ title: 'Eigene Aufgaben', tasks: custom })
  return { open, done: completedActionTasks(tasks) }
}

/**
 * Aufgaben je AK für die Übersicht. Was zu keinem vorhandenen AK gehört, liegt bei der AK-Leitung,
 * genauso wie der Server automatische Aufgaben ohne zuständigen AK verteilt.
 */
export function assignTasksToWorkgroups(
  tasks: readonly ActionTask[],
  workgroups: readonly { id: string, kind?: string }[],
): Map<string, ActionTask[]> {
  const assigned = new Map<string, ActionTask[]>(workgroups.map(group => [group.id, []]))
  const leadId = workgroups.find(group => group.kind === 'lead')?.id
  for (const task of tasks) {
    const entries = assigned.get(task.workgroupId ?? '') ?? assigned.get(leadId ?? '')
    entries?.push(task)
  }
  return assigned
}

/** Offenes in der vorhandenen Reihenfolge, Erledigtes mit dem Neuesten zuerst */
export function splitActionTasks(tasks: readonly ActionTask[]): { open: ActionTask[], done: ActionTask[] } {
  return { open: tasks.filter(task => task.status !== 'done'), done: completedActionTasks(tasks) }
}

const PROGRESS_UNITS: Record<string, [singular: string, plural: string]> = {
  schedule: ['Tag', 'Tagen'],
  recipes: ['Mahlzeit', 'Mahlzeiten'],
  shopping: ['Rezept', 'Rezepten'],
}

function formatTaskProgress(task: ActionTask): string | null {
  const unit = PROGRESS_UNITS[task.taskKey ?? '']
  if (!unit || !task.progress || task.progress.total === 0) return task.progressLabel
  const { current, total } = task.progress
  return `${current} von ${total} ${total === 1 ? unit[0] : unit[1]}`
}

/** Zweite Zeile einer Aufgabe innerhalb ihrer Aktion */
export function formatTaskStatusLine(task: ActionTask): string | undefined {
  const formatDay = (value: string) => formatDateDe(value, { day: 'numeric', month: 'long' })
  if (task.status === 'done') {
    const label = task.isManual ? 'Von Hand erledigt' : 'Erledigt'
    return task.completedAt ? `${label} am ${formatDay(task.completedAt)}` : label
  }
  const isNow = task.kind === 'auto' && task.status === 'now'
  return [
    isNow ? 'Jetzt dran' : task.targetDate && `bis ${formatDay(task.targetDate)}`,
    task.isManual ? 'von Hand geöffnet' : isNow && formatTaskProgress(task),
  ].filter(Boolean).join(' · ') || undefined
}

/** Führt bei offenen automatischen Aufgaben nicht nur zur Aktion, sondern direkt zur passenden Stelle. */
export function getTaskLink(task: ActionTask): string {
  if (!task.taskKey || task.status === 'done') return task.link
  return `${task.link}${task.link.includes('?') ? '&' : '?'}task=${encodeURIComponent(task.taskKey)}`
}

/** Material kommt erst nach der Aktion zurück. Bis dahin ist die Aufgabe weder zu sehen, noch zählt sie mit. */
export function isVisibleTask(task: ActionTask): boolean {
  return task.taskKey !== 'return' || task.status !== 'later'
}

export interface ActionTaskSuccess {
  /** `action` oder die ID des AKs */
  key: string
  title: string
}

/** Wer vor dem Beginn mit allem fertig ist. Die Rückgabe kommt erst nach der Aktion und zählt nicht mit. */
export function listActionTaskSuccesses(tasks: readonly ActionTask[], actionTitle: string): ActionTaskSuccess[] {
  const relevant = tasks.filter(task => task.taskKey !== 'return')
  const isReady = (entries: readonly ActionTask[]) =>
    entries.some(task => task.kind === 'auto') && entries.every(task => task.status === 'done')
  const successes: ActionTaskSuccess[] = []
  if (isReady(relevant)) {
    successes.push({ key: 'action', title: `${actionTitle.replace(/\s+\d{4}$/, '')} ist startklar!` })
  }
  const workgroups = new Map<string, string>()
  for (const task of relevant) {
    if (task.workgroupId && task.workgroupName) workgroups.set(task.workgroupId, task.workgroupName)
  }
  for (const [id, name] of workgroups) {
    if (isReady(relevant.filter(task => task.workgroupId === id))) {
      successes.push({ key: id, title: `${name} ist startklar!` })
    }
  }
  return successes
}

export function countActionTasks(tasks: readonly ActionTask[]): { done: number, total: number } {
  return { done: tasks.filter(task => task.status === 'done').length, total: tasks.length }
}

/** Zähler in der Navigation: Umfang der Ansicht „Dringende Aufgaben“. */
export function countDueNow(tasks: readonly ActionTask[]): number {
  return tasks.filter(task => task.isMine && isUrgentTask(task)).length
}

/** Kurzer Hinweis am rechten Rand der Zeile. */
export function formatTaskHint(task: ActionTask): string | undefined {
  if (task.status !== 'done') return task.progressLabel ?? undefined
  return task.completedAt ? formatDateDe(task.completedAt, { day: 'numeric', month: 'short' }) : undefined
}

/** Zweite Zeile einer offenen Aufgabe in der Übersicht aller Aktionen */
export function formatTaskDetails(task: ActionTask, scope: ActionTaskScope): string | undefined {
  if (task.status === 'done') return undefined
  return [
    scope === 'all' && isUrgentTask(task) && 'Jetzt dran',
    task.targetDate && `bis ${formatDateDe(task.targetDate, { day: 'numeric', month: 'short' })}`,
  ].filter(Boolean).join(' · ') || undefined
}

/**
 * Lädt die Aufgaben einer Organisation und hakt eigene Aufgaben sofort ab.
 * Schlägt das Speichern fehl, gilt wieder der Stand des Servers.
 */
export function createActionTasksSession(
  getContext: () => ActionTasksContext | null,
  source: ActionTasksSource,
  publish: (state: ActionTasksState) => void,
) {
  let generation = 0
  /** Wechselt mit Konto oder Organisation */
  let scope = 0
  let controller: AbortController | undefined
  let items: ActionTask[] | null = null
  /** Noch nicht bestätigte Häkchen; gelten auch über zwischenzeitlich geladenen Daten */
  const pending = new Map<string, boolean>()

  const withStatus = (task: ActionTask, done: boolean): ActionTask =>
    ({ ...task, status: done ? 'done' : 'now', completedAt: null })

  function publishItems() {
    if (!items) return
    publish({
      status: 'ready',
      items: items.map((task) => {
        const done = pending.get(task.id)
        return done === undefined ? task : withStatus(task, done)
      }),
      error: '',
    })
  }

  function invalidate() {
    generation++
    scope++
    controller?.abort()
    controller = undefined
    items = null
    pending.clear()
    publish(emptyActionTasksState())
  }

  async function load() {
    const context = getContext()
    if (!context) return invalidate()
    controller?.abort()
    const ticket = ++generation
    const abort = new AbortController()
    controller = abort

    // Beim Aktualisieren bleibt die bisherige Liste stehen
    if (!items) publish({ ...emptyActionTasksState(), status: 'loading' })
    try {
      const next = parseActionTasksResponse(await source.load(context.organizationId, abort.signal), context.organizationId)
      if (ticket !== generation) return
      items = next
      publishItems()
    }
    catch (error) {
      if (ticket !== generation || items) return
      const failure = error as { statusCode?: number, status?: number } | null
      publish({
        ...emptyActionTasksState(),
        status: 'error',
        error: (failure?.statusCode ?? failure?.status) === 403
          ? 'Du hast keinen Zugriff auf die Aufgaben dieser Organisation.'
          : 'Die Aufgaben konnten nicht geladen werden.',
      })
    }
    finally {
      if (controller === abort) controller = undefined
    }
  }

  /** Eine Ansicht wurde geöffnet: aktualisieren, außer es wird schon geladen. */
  async function refresh() {
    if (!controller) await load()
  }

  /** Wirft den Fehler des Servers, damit die Ansicht ihn melden kann. */
  async function setDone(id: string, done: boolean) {
    const context = getContext()
    const task = items?.find(item => item.id === id)
    if (!context || !task || task.kind !== 'custom' || !task.canEdit || pending.has(id)) return
    const startedIn = scope
    pending.set(id, done)
    publishItems()
    try {
      const revision = await source.setDone(context.organizationId, task, done)
      if (startedIn !== scope) return
      items = items?.map(item => item.id === id ? { ...withStatus(item, done), revision } : item) ?? null
    }
    catch (error) {
      if (startedIn === scope) throw error
    }
    finally {
      if (startedIn === scope) {
        pending.delete(id)
        publishItems()
        void load()
      }
    }
  }

  return { load, refresh, invalidate, setDone }
}
