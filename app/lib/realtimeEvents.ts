const POSITIVE_UINT64_PATTERN = /^[1-9][0-9]{0,19}$/
const SAFE_CLIENT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

export const REALTIME_EVENT_TYPES = [
  'action.created',
  'action.updated',
  'action.archived',
  'action.workgroup.changed',
  'action.task.changed',
  'action.note.changed',
  'action.attachment.changed',
  'action.material.changed',
  'planner.block.created',
  'planner.block.updated',
  'planner.block.moved',
  'planner.block.archived',
  'planner.day.changed',
  'cookbook.recipe.changed',
  'cookbook.ingredient.changed',
  'cookbook.shopping.changed',
  'material.changed',
  'material.group.changed',
  'material.log.changed',
  'material.group.log.changed',
  'material.preset.changed',
  'scanner.return.changed',
  'damage.changed',
  'organization.modules.changed',
  'organization.logo.changed',
  'organization.details.changed',
  'organization.status.changed',
  'user.changed',
  'role.permissions.changed',
  'account_request.changed',
] as const

export type RealtimeEventType = (typeof REALTIME_EVENT_TYPES)[number]
export type RealtimeConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting'

export interface RealtimeEventDto {
  type: RealtimeEventType
  organizationId: string
  actionId: string | null
  entityId: string | null
  revision: number | null
  actorUserId: string | null
  clientId: string | null
  timestamp: string
  payload: unknown
}

export interface ActiveBlockEdit {
  blockId: string
  isDirty: boolean
}

export interface PlannerRemoteConflict<TBlock = unknown> {
  blockId: string
  kind: 'updated' | 'deleted'
  remoteBlock?: TBlock
}

let cachedClientId: string | null = null

export function getRealtimeClientId(): string {
  if (cachedClientId) return cachedClientId
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    cachedClientId = globalThis.crypto.randomUUID()
    return cachedClientId
  }
  const fallback = `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`
  cachedClientId = SAFE_CLIENT_ID_PATTERN.test(fallback) ? fallback : `tab_${Date.now()}`
  return cachedClientId
}

export function realtimeClientHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {}
  return { 'X-Client-Id': getRealtimeClientId() }
}

export function isValidRealtimeId(value: unknown): value is string {
  return typeof value === 'string' && POSITIVE_UINT64_PATTERN.test(value)
}

export function realtimeEventsPath(organizationId: string, actionId?: string | null): string {
  if (!isValidRealtimeId(organizationId)) {
    throw new Error('Ungültige Organisations-ID für Live-Updates.')
  }
  const base = `/api/organizations/${organizationId}/events`
  if (!actionId) return base
  if (!isValidRealtimeId(actionId)) {
    throw new Error('Ungültige Aktions-ID für Live-Updates.')
  }
  return `${base}?actionId=${encodeURIComponent(actionId)}`
}

const EVENT_TYPE_SET = new Set<string>(REALTIME_EVENT_TYPES)

export function parseRealtimeEvent(
  raw: string,
  expectedOrganizationId: string,
  expectedActionId?: string | null,
): RealtimeEventDto | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  }
  catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const record = parsed as Record<string, unknown>

  if (typeof record.type !== 'string' || !EVENT_TYPE_SET.has(record.type)) return null
  if (!isValidRealtimeId(record.organizationId) || record.organizationId !== expectedOrganizationId) return null

  const actionId = record.actionId === null || record.actionId === undefined
    ? null
    : (isValidRealtimeId(record.actionId) ? record.actionId : null)
  if (record.actionId !== null && record.actionId !== undefined && actionId === null) return null
  if (expectedActionId && actionId !== expectedActionId) return null

  const entityId = record.entityId === null || record.entityId === undefined
    ? null
    : (isValidRealtimeId(record.entityId) ? record.entityId : null)

  const revision = typeof record.revision === 'number' && Number.isInteger(record.revision) && record.revision >= 1
    ? record.revision
    : null

  const actorUserId = typeof record.actorUserId === 'string' && isValidRealtimeId(record.actorUserId)
    ? record.actorUserId
    : null

  const clientId = typeof record.clientId === 'string' && SAFE_CLIENT_ID_PATTERN.test(record.clientId)
    ? record.clientId
    : null

  const timestamp = typeof record.timestamp === 'string' ? record.timestamp : new Date().toISOString()

  return {
    type: record.type as RealtimeEventType,
    organizationId: record.organizationId,
    actionId,
    entityId,
    revision,
    actorUserId,
    clientId,
    timestamp,
    payload: record.payload ?? null,
  }
}

// Live payloads carry the sender's own isAssigned flag. Workgroup changes carry none at all.
export function affectsOwnActionAssignment(
  event: Pick<RealtimeEventDto, 'type' | 'actorUserId'>,
  currentUserId: string,
): boolean {
  if (event.type === 'action.workgroup.changed') return true
  return (event.type === 'action.created' || event.type === 'action.updated')
    && event.actorUserId !== currentUserId
}

export function mergeActionSummaryEvent<TSummary extends { id: string, startDate: string, revision: number, isAssigned?: boolean }>(
  items: TSummary[],
  event: RealtimeEventDto,
  mapSummary: (payload: unknown, organizationId: string) => TSummary | null,
  currentUserId: string,
): TSummary[] {
  if (event.type === 'action.archived') {
    if (!event.actionId) return items
    const existing = items.find(item => item.id === event.actionId)
    if (existing && event.revision !== null && event.revision < existing.revision) return items
    return items.filter(item => item.id !== event.actionId)
  }

  if (event.type !== 'action.created' && event.type !== 'action.updated') return items
  const mapped = mapSummary(event.payload, event.organizationId)
  if (!mapped) return items

  const existing = items.find(item => item.id === mapped.id)
  if (existing && mapped.revision < existing.revision) return items
  const incoming = affectsOwnActionAssignment(event, currentUserId)
    ? { ...mapped, isAssigned: existing?.isAssigned ?? false }
    : mapped

  const next = existing
    ? items.map(item => (item.id === incoming.id ? incoming : item))
    : [...items, incoming]
  return next.sort((a, b) => a.startDate.localeCompare(b.startDate))
}

export function resolvePlannerRealtimeEvent<TBlock extends { id: string, revision?: number }>(
  events: TBlock[],
  event: RealtimeEventDto,
  activeEdit: ActiveBlockEdit | null,
  mapBlock: (payload: unknown, organizationId: string, actionId: string) => TBlock | null,
): { events: TBlock[], conflict: PlannerRemoteConflict<TBlock> | null, updatedBlock: TBlock | null } {
  if (event.type === 'planner.block.archived') {
    const blockId = event.entityId
    if (!blockId) return { events, conflict: null, updatedBlock: null }
    const existing = events.find(item => item.id === blockId)
    if (existing && typeof existing.revision === 'number' && event.revision !== null && event.revision < existing.revision) {
      return { events, conflict: null, updatedBlock: null }
    }
    const nextEvents = events.filter(item => item.id !== blockId)
    if (activeEdit && activeEdit.blockId === blockId) {
      return {
        events: nextEvents,
        conflict: { blockId, kind: 'deleted' },
        updatedBlock: null,
      }
    }
    return { events: nextEvents, conflict: null, updatedBlock: null }
  }

  if (
    event.type !== 'planner.block.created'
    && event.type !== 'planner.block.updated'
    && event.type !== 'planner.block.moved'
  ) {
    return { events, conflict: null, updatedBlock: null }
  }

  if (!event.actionId) return { events, conflict: null, updatedBlock: null }
  const incoming = mapBlock(event.payload, event.organizationId, event.actionId)
  if (!incoming) return { events, conflict: null, updatedBlock: null }

  const existing = events.find(item => item.id === incoming.id)
  if (
    existing
    && typeof existing.revision === 'number'
    && typeof incoming.revision === 'number'
    && incoming.revision <= existing.revision
  ) {
    return { events, conflict: null, updatedBlock: null }
  }

  if (activeEdit && activeEdit.blockId === incoming.id && activeEdit.isDirty) {
    return {
      events,
      conflict: { blockId: incoming.id, kind: 'updated', remoteBlock: incoming },
      updatedBlock: null,
    }
  }

  const nextEvents = existing
    ? events.map(item => (item.id === incoming.id ? incoming : item))
    : [...events, incoming]
  return { events: nextEvents, conflict: null, updatedBlock: incoming }
}
