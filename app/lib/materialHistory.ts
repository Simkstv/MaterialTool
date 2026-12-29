import type { MaterialLogEntry } from '@/components/material/materialConfig'

export interface MaterialHistoryContext {
  userId: string
  organizationId: string
  materialId: number
}
interface MaterialHistoryItem extends MaterialLogEntry {
  id: string
}
export interface MaterialHistoryState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  entries: MaterialHistoryItem[]
  nextBeforeId: string | null
  error: string
}
export const emptyMaterialHistory = (): MaterialHistoryState => ({ status: 'idle', entries: [], nextBeforeId: null, error: '' })
const titles = {
  'Material.create': 'Material angelegt',
  'Material.edit': 'Material bearbeitet',
  'Material.delete': 'Material archiviert',
} as const
const fieldLabels = { name: 'Name', category: 'Kategorie', location: 'Lagerort', quantity: 'Menge',
  status: 'Status', isContainer: 'Materialtyp', parentId: 'Übergeordneter Container' } as const
const categoryLabels: Record<string, string> = { zelt: 'Zelt', kueche: 'Küche', tools: 'Werkzeug', hygiene: 'Hygiene', sonstiges: 'Sonstiges' }
class InvalidHistoryResponse extends Error {}
function invalid(): never { throw new InvalidHistoryResponse('Die API hat ungültige oder fremde Logbuchdaten geliefert.') }
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid()
  return value as Record<string, unknown>
}
function id(value: unknown): string {
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,19}$/.test(value) || BigInt(value) > 18446744073709551615n) invalid()
  return value
}
function displayValue(field: string, value: string): string {
  if (field === 'isContainer') return value === 'true' ? 'Container' : value === 'false' ? 'Einzelmaterial' : value
  if (field === 'parentId') return value ? `#${value}` : 'Oberste Ebene'
  if (field === 'category' && Object.hasOwn(categoryLabels, value)) return categoryLabels[value]!
  return value || '—'
}
export function mapMaterialHistoryPage(payload: unknown, context: MaterialHistoryContext, beforeId: string | null) {
  const page = object(payload)
  if (id(page.organizationId) !== context.organizationId || page.materialId !== context.materialId
    || !Array.isArray(page.entries) || page.entries.length > 100) invalid()
  let previous = beforeId ? BigInt(id(beforeId)) : undefined
  const entries: MaterialHistoryItem[] = page.entries.map(raw => {
    const item = object(raw)
    const entryId = id(item.id)
    if (previous !== undefined && BigInt(entryId) >= previous) invalid()
    previous = BigInt(entryId)
    if (typeof item.action !== 'string' || !Object.hasOwn(titles, item.action)
      || typeof item.actorName !== 'string' || item.actorName.length > 201
      || typeof item.createdAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}$/.test(item.createdAt)
      || !Number.isFinite(Date.parse(item.createdAt)) || !Array.isArray(item.changes) || item.changes.length > 7) invalid()
    const seen = new Set<string>()
    const details = item.changes.map(rawChange => {
      const change = object(rawChange)
      if (typeof change.field !== 'string' || !Object.hasOwn(fieldLabels, change.field) || seen.has(change.field)
        || typeof change.before !== 'string' || typeof change.after !== 'string'
        || change.before.length > 255 || change.after.length > 255) invalid()
      seen.add(change.field)
      return `${fieldLabels[change.field as keyof typeof fieldLabels]}: ${displayValue(change.field, change.before)} → ${displayValue(change.field, change.after)}`
    })
    if (item.action !== 'Material.edit' && details.length) invalid()
    // Keep DATETIME wall-clock values as stored; no timezone offset is invented.
    const stamp = item.createdAt
    return { id: entryId, type: 'note', title: titles[item.action as keyof typeof titles],
      date: `${stamp.slice(8, 10)}.${stamp.slice(5, 7)}.${stamp.slice(0, 4)} · ${stamp.slice(11, 16)}`,
      timestamp: stamp, author: item.actorName || 'Unbekannt', readonly: true,
      text: details.length ? details.join('\n') : undefined }
  })
  const nextBeforeId = page.nextBeforeId === null ? null : id(page.nextBeforeId)
  if (nextBeforeId !== null && (entries.length !== 100 || entries.at(-1)?.id !== nextBeforeId)) invalid()
  return { entries, nextBeforeId }
}
function errorMessage(error: unknown): string {
  if (error instanceof InvalidHistoryResponse) return error.message
  const failure = error as { statusCode?: number; status?: number } | null
  switch (failure?.statusCode ?? failure?.status) {
    case 401: return 'Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.'
    case 403: return 'Du hast keinen Zugriff auf dieses Logbuch.'
    case 404: return 'Das Material ist nicht mehr verfügbar.'
    default: return 'Das Logbuch konnte nicht geladen werden. Bitte versuche es erneut.'
  }
}

// A revision and identity comparison are required even if fetch ignores AbortSignal.
export function createMaterialHistorySession(
  getContext: () => MaterialHistoryContext | null,
  request: (context: MaterialHistoryContext, beforeId: string | null, signal: AbortSignal) => Promise<unknown>,
  publish: (state: MaterialHistoryState) => void,
) {
  let generation = 0
  let controller: AbortController | undefined
  let state = emptyMaterialHistory()
  const keyOf = (context: MaterialHistoryContext | null) => context ? JSON.stringify([context.userId, context.organizationId, context.materialId]) : null
  let stateKey: string | null = null
  function set(next: MaterialHistoryState) { state = next; publish(next) }
  function invalidate() {
    generation++
    controller?.abort()
    controller = undefined
    stateKey = null
    set(emptyMaterialHistory())
  }
  async function load(older = false) {
    const context = getContext()
    const key = keyOf(context)
    if (!older || stateKey !== key) invalidate()
    if (!context || !key) return
    if (older && (controller || !state.nextBeforeId || stateKey !== key)) return
    const beforeId = older ? state.nextBeforeId : null
    const snapshot = state
    const ticket = ++generation
    const active = new AbortController()
    controller = active
    stateKey = key
    const current = () => generation === ticket && keyOf(getContext()) === key && !active.signal.aborted
    set({ ...snapshot, status: 'loading', error: '' })
    try {
      const payload = await request(context, beforeId, active.signal)
      if (!current()) return
      const result = mapMaterialHistoryPage(payload, context, beforeId)
      if (current()) set({ status: 'ready', entries: [...snapshot.entries, ...result.entries], nextBeforeId: result.nextBeforeId, error: '' })
    } catch (error) {
      if (!current()) return
      const failure = error as { statusCode?: number; status?: number } | null
      const code = failure?.statusCode ?? failure?.status
      // Denied, missing or invalid data clears cached pages. A transient paging error can be retried.
      const retain = older && ![401, 403, 404].includes(code ?? 0) && !(error instanceof InvalidHistoryResponse)
      set({ ...(retain ? snapshot : emptyMaterialHistory()), status: 'error', error: errorMessage(error) })
    } finally {
      if (controller === active) controller = undefined
    }
  }
  return { invalidate, reload: () => load(), loadOlder: () => load(true) }
}
