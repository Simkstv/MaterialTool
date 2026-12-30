import type { MaterialLogEntry } from '@/components/material/materialConfig'
import { emptyMaterialHistory, type MaterialHistoryState } from '@/lib/materialHistory'
import type { MaterialGroupWritePayload } from '@/lib/materialGroups'

export interface MaterialGroupHistoryContext {
  userId: string
  organizationId: string
  groupId: number
}

export interface MaterialGroupLockMeta {
  isLocked: boolean
  explicitTransition: boolean
  reason?: string
}

export interface MaterialGroupHistoryItem extends MaterialLogEntry {
  id: string
  lockMeta?: MaterialGroupLockMeta
}

export type MaterialGroupHistoryState = Omit<MaterialHistoryState, 'entries'> & {
  entries: MaterialGroupHistoryItem[]
}

export const emptyMaterialGroupHistory = (): MaterialGroupHistoryState => emptyMaterialHistory()

const titles = {
  'MaterialGroup.create': 'Gruppe angelegt',
  'MaterialGroup.edit': 'Gruppe bearbeitet',
  'MaterialGroup.delete': 'Gruppe archiviert',
} as const

const fieldLabels = {
  name: 'Name',
  category: 'Kategorie',
  notes: 'Notizen',
  isLocked: 'Sperre',
  lockReason: 'Sperrgrund',
  itemCount: 'Materialpositionen',
  items: 'Zuordnungen',
} as const

const categoryLabels: Record<string, string> = {
  zelt: 'Zelt',
  kueche: 'Küche',
  tools: 'Werkzeug',
  hygiene: 'Hygiene',
  sonstiges: 'Sonstiges',
}

class InvalidGroupHistoryResponse extends Error {}

function invalid(): never {
  throw new InvalidGroupHistoryResponse('Die API hat ungültige oder fremde Gruppenlogbuchdaten geliefert.')
}

function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid()
  return value as Record<string, unknown>
}

function parseUint64(value: unknown): string {
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,19}$/.test(value) || BigInt(value) > 18446744073709551615n) invalid()
  return value
}

function parseSummaryMeta(value: unknown, action: keyof typeof titles): { lines: string[]; isLocked?: boolean } {
  if (value === null || value === undefined) return { lines: [] }
  if (action === 'MaterialGroup.delete') invalid()
  const summary = asObject(value)
  const lines: string[] = []
  let isLocked: boolean | undefined
  if (summary.name !== null && summary.name !== undefined) {
    if (typeof summary.name !== 'string' || summary.name.length > 150) invalid()
    if (summary.name) lines.push(`Name: ${summary.name}`)
  }
  if (summary.isLocked !== null && summary.isLocked !== undefined) {
    if (typeof summary.isLocked !== 'boolean') invalid()
    isLocked = summary.isLocked
    lines.push(`Sperre: ${summary.isLocked ? 'Gesperrt' : 'Entsperrt'}`)
  }
  if (summary.itemCount !== null && summary.itemCount !== undefined) {
    if (typeof summary.itemCount !== 'number' || !Number.isInteger(summary.itemCount)
      || summary.itemCount < 0 || summary.itemCount > 250) invalid()
    lines.push(`Materialpositionen: ${summary.itemCount}`)
  }
  return { lines, isLocked }
}

function displayValue(field: string, value: string): string {
  if (field === 'isLocked') return value === 'true' ? 'Gesperrt' : value === 'false' ? 'Entsperrt' : value
  if (field === 'category' && Object.hasOwn(categoryLabels, value)) return categoryLabels[value]!
  return value || '—'
}

export function mapMaterialGroupHistoryPage(
  payload: unknown,
  context: MaterialGroupHistoryContext,
  beforeId: string | null,
) {
  const page = asObject(payload)
  if (parseUint64(page.organizationId) !== context.organizationId
    || page.groupId !== context.groupId
    || !Array.isArray(page.entries)
    || page.entries.length > 100) invalid()

  let previous = beforeId ? BigInt(parseUint64(beforeId)) : undefined
  const entries: MaterialGroupHistoryItem[] = page.entries.map(raw => {
    const item = asObject(raw)
    const entryId = parseUint64(item.id)
    if (previous !== undefined && BigInt(entryId) >= previous) invalid()
    previous = BigInt(entryId)

    if (typeof item.action !== 'string' || !Object.hasOwn(titles, item.action)
      || typeof item.actorName !== 'string' || item.actorName.length > 201
      || typeof item.createdAt !== 'string'
      || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}$/.test(item.createdAt)
      || !Number.isFinite(Date.parse(item.createdAt))
      || !Array.isArray(item.changes)
      || item.changes.length > 7) invalid()

    const action = item.action as keyof typeof titles
    const seen = new Set<string>()
    let explicitLocked: boolean | undefined
    let lockReasonAfter: string | undefined
    const details = item.changes.map(rawChange => {
      const change = asObject(rawChange)
      if (typeof change.field !== 'string' || !Object.hasOwn(fieldLabels, change.field) || seen.has(change.field)
        || typeof change.before !== 'string' || typeof change.after !== 'string'
        || change.before.length > 255 || change.after.length > 255) invalid()
      seen.add(change.field)
      if (change.field === 'isLocked') {
        explicitLocked = change.after === 'true' ? true : change.after === 'false' ? false : undefined
      }
      else if (change.field === 'lockReason') {
        lockReasonAfter = change.after.trim() || undefined
      }
      return `${fieldLabels[change.field as keyof typeof fieldLabels]}: ${displayValue(change.field, change.before)} → ${displayValue(change.field, change.after)}`
    })
    if (action !== 'MaterialGroup.edit' && details.length) invalid()

    const summaryMeta = parseSummaryMeta(item.summary, action)
    const textLines = details.length ? details : summaryMeta.lines
    const lockMeta: MaterialGroupLockMeta | undefined = explicitLocked !== undefined
      ? { isLocked: explicitLocked, explicitTransition: true, ...(lockReasonAfter ? { reason: lockReasonAfter } : {}) }
      : summaryMeta.isLocked !== undefined
        ? { isLocked: summaryMeta.isLocked, explicitTransition: false }
        : undefined

    // Keep DATETIME wall-clock values as stored; no timezone offset is invented.
    const stamp = item.createdAt
    return {
      id: entryId,
      type: 'note',
      title: titles[action],
      date: `${stamp.slice(8, 10)}.${stamp.slice(5, 7)}.${stamp.slice(0, 4)} · ${stamp.slice(11, 16)}`,
      timestamp: stamp,
      author: item.actorName || 'Unbekannt',
      readonly: true,
      text: textLines.length ? textLines.join('\n') : undefined,
      ...(lockMeta ? { lockMeta } : {}),
    }
  })

  const nextBeforeId = page.nextBeforeId === null ? null : parseUint64(page.nextBeforeId)
  if (nextBeforeId !== null && (entries.length !== 100 || entries.at(-1)?.id !== nextBeforeId)) invalid()
  return { entries, nextBeforeId }
}

/**
 * Extracts only genuine group lock/unlock transitions as clean timeline entries
 * matching the frontend design, ignoring unrelated audit edits.
 */
export function toGroupLockTimelineEntries(entries: MaterialGroupHistoryItem[]): MaterialLogEntry[] {
  const result: MaterialLogEntry[] = []
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!
    const meta = entry.lockMeta
    if (!meta) continue

    let shouldEmit = meta.explicitTransition
    if (!shouldEmit) {
      let olderMeta: MaterialGroupLockMeta | undefined
      for (let j = i + 1; j < entries.length; j++) {
        if (entries[j]?.lockMeta) {
          olderMeta = entries[j]!.lockMeta
          break
        }
      }
      shouldEmit = olderMeta !== undefined && olderMeta.isLocked !== meta.isLocked
    }
    if (!shouldEmit) continue

    if (meta.isLocked) {
      result.push({
        id: `grp-lock-${entry.id}`,
        type: 'note',
        date: entry.date,
        timestamp: entry.timestamp,
        title: 'Gruppe gesperrt',
        text: meta.reason
          ? `Gruppe gesperrt: ${meta.reason}`
          : 'Gruppe für Aktionsplanungen gesperrt.',
        author: entry.author,
        readonly: true,
      })
    }
    else {
      result.push({
        id: `grp-unlock-${entry.id}`,
        type: 'checked',
        date: entry.date,
        timestamp: entry.timestamp,
        title: 'Gruppe entsperrt',
        text: 'Sperre für Aktionsplanungen aufgehoben.',
        author: entry.author,
        readonly: true,
      })
    }
  }
  return result
}

function errorMessage(error: unknown): string {
  if (error instanceof InvalidGroupHistoryResponse) return error.message
  const failure = error as { statusCode?: number; status?: number } | null
  switch (failure?.statusCode ?? failure?.status) {
    case 401: return 'Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.'
    case 403: return 'Du hast keinen Zugriff auf dieses Gruppenlogbuch.'
    case 404: return 'Die Materialgruppe ist nicht mehr verfügbar.'
    default: return 'Das Gruppenlogbuch konnte nicht geladen werden. Bitte versuche es erneut.'
  }
}

// A revision and identity comparison are required even if fetch ignores AbortSignal.
export function createMaterialGroupHistorySession(
  getContext: () => MaterialGroupHistoryContext | null,
  request: (context: MaterialGroupHistoryContext, beforeId: string | null, signal: AbortSignal) => Promise<unknown>,
  publish: (state: MaterialGroupHistoryState) => void,
) {
  let generation = 0
  let controller: AbortController | undefined
  let state = emptyMaterialGroupHistory()
  const keyOf = (context: MaterialGroupHistoryContext | null) =>
    context ? JSON.stringify([context.userId, context.organizationId, context.groupId]) : null
  let stateKey: string | null = null

  function set(next: MaterialGroupHistoryState) { state = next; publish(next) }

  function invalidate() {
    generation++
    controller?.abort()
    controller = undefined
    stateKey = null
    set(emptyMaterialGroupHistory())
  }

  async function load(older = false, options?: { silent?: boolean }) {
    const context = getContext()
    const key = keyOf(context)
    const silent = !older && options?.silent === true && stateKey === key && key !== null && state.status === 'ready'
    if (silent) {
      generation++
      controller?.abort()
      controller = undefined
    } else if (!older || stateKey !== key) {
      invalidate()
    }
    if (!context || !key) return
    if (older && (controller || !state.nextBeforeId || stateKey !== key)) return
    const beforeId = older ? state.nextBeforeId : null
    const snapshot = state
    const ticket = ++generation
    const active = new AbortController()
    controller = active
    stateKey = key
    const current = () => generation === ticket && keyOf(getContext()) === key && !active.signal.aborted
    if (!silent) set({ ...snapshot, status: 'loading', error: '' })
    try {
      const payload = await request(context, beforeId, active.signal)
      if (!current()) return
      const result = mapMaterialGroupHistoryPage(payload, context, beforeId)
      if (current()) {
        set({
          status: 'ready',
          entries: older ? [...snapshot.entries, ...result.entries] : result.entries,
          nextBeforeId: result.nextBeforeId,
          error: '',
        })
      }
    } catch (error) {
      if (!current()) return
      const failure = error as { statusCode?: number; status?: number } | null
      const code = failure?.statusCode ?? failure?.status
      const fatal = [401, 403, 404].includes(code ?? 0) || error instanceof InvalidGroupHistoryResponse
      if (silent && !fatal) return
      // Denied, missing or invalid data clears cached pages. A transient paging error can be retried.
      const retain = older && !fatal
      set({ ...(retain ? snapshot : emptyMaterialGroupHistory()), status: 'error', error: errorMessage(error) })
    } finally {
      if (controller === active) controller = undefined
    }
  }

  return { invalidate, reload: (options?: { silent?: boolean }) => load(false, options), loadOlder: () => load(true) }
}

// Normalized write fingerprint excluding revision so server revision bumps never re-trigger autosave.
export function groupWriteFingerprint(payload: MaterialGroupWritePayload): string {
  const lockReason = payload.isLocked ? ((payload.lockReason ?? '').trim() || null) : null
  return JSON.stringify({
    name: payload.name.trim(),
    category: payload.category,
    notes: payload.notes.trim(),
    isLocked: payload.isLocked,
    lockReason,
    items: payload.items.map(item => [item.materialId, item.amount]),
  })
}

export type GroupAutosaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'invalid' | 'conflict' | 'error'

export interface GroupAutosaveState {
  status: GroupAutosaveStatus
  message: string
}

export interface GroupAutosaveSaveResult {
  status: 'success' | 'conflict' | 'error' | 'stale'
  message?: string
}

export interface GroupAutosaveOptions {
  delayMs?: number
  getFingerprint: () => string | null
  isValid: () => boolean
  hasConflict: () => boolean
  save: (fingerprint: string) => Promise<GroupAutosaveSaveResult>
  publish: (state: GroupAutosaveState) => void
  schedule?: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>
  clearScheduled?: (timer: ReturnType<typeof setTimeout>) => void
}

const defaultConflictMessage = 'Die Gruppe wurde zwischenzeitlich geändert. Automatisches Speichern ist pausiert.'
const defaultInvalidMessage = 'Automatisch speichern pausiert – bitte prüfe die Eingaben.'
const defaultErrorMessage = 'Speichern fehlgeschlagen. Automatisches Speichern ist pausiert.'

export function createGroupAutosaveController(options: GroupAutosaveOptions) {
  const delayMs = options.delayMs ?? 900
  const schedule = options.schedule ?? ((callback, ms) => setTimeout(callback, ms))
  const clearScheduled = options.clearScheduled ?? (timer => clearTimeout(timer))

  let generation = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let active = false
  let inFlight = false
  let blockedByConflict = false
  let lastSavedFingerprint: string | null = null
  let failedFingerprint: string | null = null
  let state: GroupAutosaveState = { status: 'idle', message: '' }

  function publish(next: GroupAutosaveState) {
    state = next
    options.publish(next)
  }

  function clearTimer() {
    if (timer !== undefined) {
      clearScheduled(timer)
      timer = undefined
    }
  }

  function cancel() {
    generation++
    clearTimer()
    active = false
    inFlight = false
    blockedByConflict = false
    lastSavedFingerprint = null
    failedFingerprint = null
    publish({ status: 'idle', message: '' })
  }

  function start(baselineFingerprint: string) {
    cancel()
    active = true
    lastSavedFingerprint = baselineFingerprint
  }

  function markConflict(message?: string) {
    clearTimer()
    blockedByConflict = true
    publish({ status: 'conflict', message: message || defaultConflictMessage })
  }

  function markSaved(savedFingerprint: string) {
    clearTimer()
    lastSavedFingerprint = savedFingerprint
    failedFingerprint = null
    blockedByConflict = false
    if (active && options.getFingerprint() === savedFingerprint) {
      publish({ status: 'saved', message: '' })
    }
  }

  function notifyChange() {
    if (!active) return
    if (blockedByConflict || options.hasConflict()) {
      markConflict()
      return
    }
    const current = options.getFingerprint()
    if (current === null) return
    if (current === lastSavedFingerprint) {
      clearTimer()
      failedFingerprint = null
      if (!inFlight && state.status !== 'saved') publish({ status: 'idle', message: '' })
      return
    }
    // Never auto-retry a failed write for the exact same content.
    if (current === failedFingerprint) return
    if (!options.isValid()) {
      clearTimer()
      if (!inFlight) publish({ status: 'invalid', message: defaultInvalidMessage })
      return
    }
    if (inFlight) return
    clearTimer()
    publish({ status: 'pending', message: '' })
    const ticket = generation
    timer = schedule(() => {
      timer = undefined
      if (ticket === generation && active) void flush()
    }, delayMs)
  }

  async function flush() {
    if (!active || inFlight) return
    if (blockedByConflict || options.hasConflict()) {
      markConflict()
      return
    }
    const targetFingerprint = options.getFingerprint()
    if (targetFingerprint === null
      || targetFingerprint === lastSavedFingerprint
      || targetFingerprint === failedFingerprint) return
    if (!options.isValid()) {
      publish({ status: 'invalid', message: defaultInvalidMessage })
      return
    }
    clearTimer()
    const ticket = generation
    inFlight = true
    publish({ status: 'saving', message: '' })

    let result: GroupAutosaveSaveResult
    try {
      result = await options.save(targetFingerprint)
    } catch {
      result = { status: 'error', message: defaultErrorMessage }
    }

    if (ticket !== generation || !active) return
    inFlight = false

    if (result.status === 'stale') {
      publish({ status: 'idle', message: '' })
      return
    }
    if (result.status === 'conflict') {
      blockedByConflict = true
      failedFingerprint = targetFingerprint
      publish({ status: 'conflict', message: result.message || defaultConflictMessage })
      return
    }
    if (result.status === 'error') {
      failedFingerprint = targetFingerprint
      publish({ status: 'error', message: result.message || defaultErrorMessage })
      return
    }

    lastSavedFingerprint = targetFingerprint
    failedFingerprint = null
    if (options.hasConflict()) {
      markConflict()
      return
    }
    const latest = options.getFingerprint()
    if (latest !== null && latest !== lastSavedFingerprint) {
      notifyChange()
    } else {
      publish({ status: 'saved', message: '' })
    }
  }

  return {
    start,
    cancel,
    pauseTimer: clearTimer,
    markConflict,
    markSaved,
    notifyChange,
    flush,
    get lastSavedFingerprint() { return lastSavedFingerprint },
    get state() { return state },
  }
}
