import type { Material, MaterialCategory, MaterialStatus } from '@/components/material/materialConfig'

export interface MaterialReadContext {
  userId: string
  organizationId: string
}

export interface MaterialReadState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  items: Material[]
  error: string
}

export const emptyMaterialReadState = (): MaterialReadState => ({ status: 'idle', items: [], error: '' })

// Keep BIGINT IDs as decimal strings in URLs, never convert them to a JS number.
export function materialListPath(organizationId: string): string {
  if (!/^[1-9][0-9]{0,19}$/.test(organizationId) || BigInt(organizationId) > 18446744073709551615n) {
    throw new Error('Ungültige Organisations-ID.')
  }
  return `/api/organizations/${organizationId}/materials`
}

const categories = new Set<MaterialCategory>(['zelt', 'kueche', 'tools', 'hygiene', 'sonstiges'])
const statuses = new Set<MaterialStatus>([
  'Im Lager', 'Außer Haus', 'In Reparatur', 'Überprüfen', 'Beschädigt', 'Defekt', 'Verbraucht', 'Leer',
])

class InvalidMaterialResponse extends Error {}

function invalidResponse(): never {
  throw new InvalidMaterialResponse('Die API hat ungültige oder nicht zu dieser Organisation gehörende Materialdaten geliefert.')
}

function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalidResponse()
  return value as Record<string, unknown>
}

function uint(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 4294967295) invalidResponse()
  return value
}

function text(value: unknown): string {
  if (typeof value !== 'string') invalidResponse()
  return value
}

function optionalText(value: unknown): string | undefined {
  return value == null ? undefined : text(value)
}

function organizationIdFromResponse(value: unknown): string {
  // The current C# model serializes ulong as a JSON number. Refuse values
  // that cannot be represented exactly instead of accepting a rounded ID.
  if (typeof value === 'string') return value
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value)
  return invalidResponse()
}

export function mapMaterialInventory(payload: unknown, organizationId: string): Material[] {
  materialListPath(organizationId)
  if (!Array.isArray(payload)) invalidResponse()
  const ids = new Set<number>()
  function map(value: unknown, parentId: number | null = null, parentName?: string): Material {
    const item = asObject(value)
    if (organizationIdFromResponse(item.organizationId) !== organizationId) invalidResponse()
    const id = uint(item.id)
    if (!id || ids.has(id)) invalidResponse()
    ids.add(id)
    const revision = uint(item.revision)
    if (!revision) invalidResponse()
    if ((item.parentId ?? null) !== parentId) invalidResponse()
    const name = text(item.name)
    const category = text(item.category) as MaterialCategory
    const status = text(item.status) as MaterialStatus
    if (!categories.has(category) || !statuses.has(status) || typeof item.isContainer !== 'boolean') invalidResponse()
    if (item.archivedAt != null || !Array.isArray(item.children)) invalidResponse()
    let lastChecked: Material['lastChecked']
    if (item.lastChecked != null) {
      const checked = asObject(item.lastChecked)
      const date = text(checked.date)
      const by = checked.by == null ? null : text(checked.by)
      const source = checked.source == null ? undefined : text(checked.source)
      if (source !== undefined && source !== 'log' && source !== 'return') invalidResponse()
      lastChecked = { date, by, ...(source ? { source } : {}) }
    }
    let nextBooking: Material['nextBooking']
    if (item.nextBooking != null) {
      const booking = asObject(item.nextBooking)
      const actionId = booking.actionId == null ? undefined : text(booking.actionId)
      const actionName = text(booking.actionName)
      const dateRange = text(booking.dateRange)
      nextBooking = { ...(actionId ? { actionId } : {}), actionName, dateRange }
    }
    return {
      id,
      revision,
      name,
      parentId,
      belongsTo: parentName,
      quantity: uint(item.quantity),
      targetQuantity: item.targetQuantity == null ? undefined : uint(item.targetQuantity),
      category,
      subCategory: optionalText(item.subCategory),
      location: text(item.location),
      status,
      inventoryNumber: optionalText(item.inventoryNumber),
      isContainer: item.isContainer,
      ...(lastChecked ? { lastChecked } : {}),
      ...(nextBooking ? { nextBooking } : {}),
      children: item.children.map(child => map(child, id, name)),
    }
  }
  return payload.map(item => map(item))
}

function errorText(error: unknown): string {
  if (error instanceof InvalidMaterialResponse) return error.message
  const failure = error as { statusCode?: number; status?: number } | null
  const code = failure?.statusCode ?? failure?.status
  if (code === 401) return 'Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.'
  if (code === 403) return 'Du hast keinen Zugriff auf die Materialliste dieser Organisation.'
  return 'Die Materialliste konnte nicht geladen werden. Bitte versuche es erneut.'
}

// Each request captures both identity and organization. Abort is a resource
// optimization, not the security boundary: late resolutions are also ignored.
export function createMaterialReadSession(
  getContext: () => MaterialReadContext | null,
  request: (organizationId: string, signal: AbortSignal) => Promise<unknown>,
  publish: (state: MaterialReadState) => void,
) {
  let generation = 0
  let controller: AbortController | undefined

  function invalidate() {
    generation++
    controller?.abort()
    controller = undefined
    publish(emptyMaterialReadState())
  }

  async function load(options?: { silent?: boolean }) {
    const silent = options?.silent === true
    if (silent) {
      generation++
      controller?.abort()
      controller = undefined
    } else {
      invalidate()
    }
    const context = getContext()
    if (!context) {
      if (!silent) publish({ status: 'error', items: [], error: 'Keine aktive Organisation oder keine Berechtigung für die Materialliste.' })
      return
    }
    const { userId, organizationId } = context
    const ticket = generation
    const currentController = new AbortController()
    controller = currentController
    function current() {
      const next = getContext()
      return ticket === generation && !currentController.signal.aborted
        && next?.userId === userId && next.organizationId === organizationId
    }
    if (!silent) publish({ status: 'loading', items: [], error: '' })
    try {
      materialListPath(organizationId)
      const payload = await request(organizationId, currentController.signal)
      if (!current()) return
      const items = mapMaterialInventory(payload, organizationId)
      if (current()) publish({ status: 'ready', items, error: '' })
    } catch (error) {
      if (current() && !silent) publish({ status: 'error', items: [], error: errorText(error) })
    } finally {
      if (controller === currentController) controller = undefined
    }
  }

  return { load, invalidate }
}
