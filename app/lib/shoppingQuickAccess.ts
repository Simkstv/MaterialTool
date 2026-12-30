import type { ApiShoppingQuickAccessActionDto, ApiShoppingQuickAccessDto } from '@/lib/cookbookApiModel'

export interface ShoppingQuickAccessContext {
  userId: string
  organizationId: string
}

export interface ShoppingQuickAccessState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  actions: ApiShoppingQuickAccessActionDto[]
  error: string
}

export interface ParsedIsoDate {
  year: number
  month: number
  day: number
}

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

export const emptyShoppingQuickAccessState = (): ShoppingQuickAccessState => ({
  status: 'idle',
  actions: [],
  error: '',
})

export function parseIsoDateParts(value: string): ParsedIsoDate | null {
  const match = ISO_DATE_PATTERN.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const check = new Date(Date.UTC(year, month - 1, day))
  if (
    check.getUTCFullYear() !== year
    || check.getUTCMonth() !== month - 1
    || check.getUTCDate() !== day
  ) return null
  return { year, month, day }
}

export function buildShoppingListUrl(actionId: string): string {
  return `/actions/${encodeURIComponent(actionId)}?tab=shoppinglist`
}

export function createShoppingQuickAccessSession(
  getContext: () => ShoppingQuickAccessContext | null,
  request: (organizationId: string, signal: AbortSignal) => Promise<ApiShoppingQuickAccessDto>,
  publish: (state: ShoppingQuickAccessState) => void,
) {
  let generation = 0
  let controller: AbortController | undefined

  function invalidate() {
    generation++
    controller?.abort()
    controller = undefined
    publish(emptyShoppingQuickAccessState())
  }

  async function load(options?: { silent?: boolean }) {
    const silent = options?.silent === true
    if (silent) {
      generation++
      controller?.abort()
      controller = undefined
    }
    else {
      invalidate()
    }
    const context = getContext()
    if (!context) return
    const { userId, organizationId } = context
    const ticket = generation
    const abort = new AbortController()
    controller = abort
    const isCurrent = () => {
      const next = getContext()
      return generation === ticket
        && !abort.signal.aborted
        && next?.userId === userId
        && next.organizationId === organizationId
    }

    if (!silent) publish({ status: 'loading', actions: [], error: '' })
    try {
      const data = await request(organizationId, abort.signal)
      if (!isCurrent() || silent) return
      if (data.organizationId !== organizationId) {
        publish({ status: 'error', actions: [], error: 'Die Einkaufsdaten passen nicht zur aktiven Organisation.' })
        return
      }
      publish({ status: 'ready', actions: data.actions, error: '' })
    }
    catch (error) {
      if (!isCurrent() || silent) return
      const failure = error as { statusCode?: number; status?: number } | null
      const code = failure?.statusCode ?? failure?.status
      publish({
        status: 'error',
        actions: [],
        error: code === 403
          ? 'Kein Zugriff auf den Einkaufs-Schnellzugriff dieser Organisation.'
          : 'Die Einkaufs-Aktionen konnten nicht geladen werden.',
      })
    }
    finally {
      if (controller === abort) controller = undefined
    }
  }

  return { load, invalidate }
}
