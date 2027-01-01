import type { ActionSticker } from '@/lib/actionStickers'
import type { ActionTask, ActionTaskSuccess } from '@/lib/actionTasks'

/** Je seltener der Erfolg, desto größer die Feier */
export type TaskCelebrationLevel = 'task' | 'workgroup' | 'action'

export interface TaskCelebration {
  level: TaskCelebrationLevel
  /** Erfolgsmeldungen, die damit gesehen sind; leer bei `task` */
  successKeys: string[]
  title: string
  detail: string
  taskIds: string[]
}

export interface TaskSnapshot {
  tasks: readonly ActionTask[]
  successes: readonly ActionTaskSuccess[]
}

/** Vergleicht zwei Stände derselben Aktion; `null`, wenn nichts neu erledigt ist. */
export function findTaskCelebration(previous: TaskSnapshot, next: TaskSnapshot): TaskCelebration | null {
  const openBefore = new Set(previous.tasks.filter(task => task.status !== 'done').map(task => task.id))
  const completed = next.tasks.filter(task => task.status === 'done' && openBefore.has(task.id))
  const [first] = completed
  if (!first) return null

  const taskIds = completed.map(task => task.id)
  const knownSuccesses = new Set(previous.successes.map(success => success.key))
  const newSuccesses = next.successes.filter(success => !knownSuccesses.has(success.key))
  const success = newSuccesses.find(entry => entry.key === 'action') ?? newSuccesses[0]
  if (success) {
    return {
      level: success.key === 'action' ? 'action' : 'workgroup',
      // Die große Feier schließt die der AKs mit ein.
      successKeys: success.key === 'action' ? next.successes.map(entry => entry.key) : [success.key],
      title: success.title,
      detail: 'Alle Aufgaben erledigt',
      taskIds,
    }
  }

  const done = next.tasks.filter(task => task.status === 'done').length
  return {
    level: 'task',
    successKeys: [],
    title: completed.length === 1 ? first.title : `${completed.length} Aufgaben`,
    detail: `Erledigt · ${done} von ${next.tasks.length}`,
    taskIds,
  }
}

/**
 * Was ohne diese Person startklar wurde, holt sie beim Öffnen einmal nach: die ganze Aktion oder einen AK,
 * in dem sie Mitglied ist. Von mehreren Erfolgen wird nur der größte gefeiert.
 */
export function findMissedCelebration({ tasks, successes }: TaskSnapshot, isSeen: (key: string) => boolean): TaskCelebration | null {
  const relevant = tasks.filter(task => task.taskKey !== 'return')
  const action = successes.find(entry => entry.key === 'action')
  if (action) {
    if (isSeen(action.key)) return null
    return {
      level: 'action',
      successKeys: successes.map(entry => entry.key),
      title: action.title,
      detail: 'Alle Aufgaben erledigt',
      taskIds: relevant.map(task => task.id),
    }
  }

  // Nur automatische Aufgaben zeigen die Mitgliedschaft; eine eigene kann auch direkt zugewiesen sein.
  const isMember = (id: string) => relevant.some(task => task.kind === 'auto' && task.workgroupId === id && task.isMine)
  const missed = successes.filter(entry => !isSeen(entry.key) && isMember(entry.key))
  const [first] = missed
  if (!first) return null
  return {
    level: 'workgroup',
    successKeys: missed.map(entry => entry.key),
    title: first.title,
    detail: 'Alle Aufgaben erledigt',
    taskIds: relevant.filter(task => task.workgroupId === first.key).map(task => task.id),
  }
}

/** Sticker, die zufällig auf dem Hinweis landen */
export const TASK_TOAST_STICKERS = [
  'custom:epic',
  'custom:top',
  'custom:crew',
  'custom:woelfi-kopf',
  'custom:jupfi-kopf',
  'custom:regenbogen-lilie',
] as const

/** Springen heraus, wenn ein AK fertig ist */
export const WORKGROUP_STICKERS = [
  'custom:epic',
  'custom:woelfi-kopf',
  'custom:top',
  'custom:pfadi-hand',
  'custom:crew',
  'custom:jupfi-kopf',
  'custom:regenbogen-lilie',
] as const

/** Ersatz für Aktionen ohne eigene Sticker. Nur für die Animation, wird nicht gespeichert. */
export const FALLBACK_CARD_STICKERS: readonly ActionSticker[] = [
  { id: 'fallback-lager', emoji: 'custom:lager', x: 18, y: 58, rotate: -8, scale: 1.15, z: 1 },
  { id: 'fallback-epic', emoji: 'custom:epic', x: 79, y: 36, rotate: 12, scale: 1.25, z: 2 },
  { id: 'fallback-woelfi', emoji: 'custom:woelfi-kopf', x: 50, y: 56, rotate: -5, scale: 1.25, z: 3 },
  { id: 'fallback-top', emoji: 'custom:top', x: 82, y: 69, rotate: -10, scale: 0.85, z: 4 },
]
