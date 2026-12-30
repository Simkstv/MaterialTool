import type { MaterialLogEntry } from '@/components/material/materialConfig'
import { materialGroupsPath } from '@/lib/materialGroups'
import {
  InvalidMaterialLogResponse,
  formatWallClockDateDe,
  isMaterialLogIssueStatus,
  isMaterialLogRevisionConflict,
  isValidMaterialLogPhotoUrl,
  mapComposerTypeToEntryType,
  materialLogErrorMessage,
  type MaterialLogEntryType,
  type MaterialLogFlagsPayload,
  type MaterialLogIssueStatus,
  type MaterialLogUpdatePayload,
} from '@/lib/materialLogEntries'

export type MaterialGroupLogSourceType = 'group' | 'material'

export interface MaterialGroupLogContext {
  userId: string
  organizationId: string
  groupId: number
}

export interface MaterialGroupLogEntryRecord {
  sourceType: MaterialGroupLogSourceType
  timelineId: string
  id: string
  organizationId: string
  groupId: number
  materialId: number | null
  materialName: string | null
  authorUserId: string | null
  authorName: string
  entryType: MaterialLogEntryType
  materialStatus?: MaterialLogIssueStatus | null
  body: string
  isPinned: boolean
  isResolved: boolean
  resolvedAt: string | null
  revision: number
  createdAt: string
  updatedAt: string
  photoUrl?: string | null
  photoName?: string | null
  actionId?: string | null
}

export interface MaterialGroupLogState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  entries: MaterialGroupLogEntryRecord[]
  error: string
}

export const emptyMaterialGroupLogState = (): MaterialGroupLogState => ({
  status: 'idle',
  entries: [],
  error: '',
})

export function materialGroupLogsPath(organizationId: string, groupId: number): string {
  if (!Number.isInteger(groupId) || groupId <= 0 || groupId > 4294967295) {
    throw new Error('Ungültige Gruppen-ID.')
  }
  return `${materialGroupsPath(organizationId)}/${groupId}/logs`
}

const allowedSourceTypes = new Set<MaterialGroupLogSourceType>(['group', 'material'])
const allowedEntryTypes = new Set<MaterialLogEntryType>(['note', 'info', 'check', 'issue'])
const wallClockRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,7})?$/
const uint64Regex = /^[1-9][0-9]{0,19}$/

function invalidResponse(): never {
  throw new InvalidMaterialLogResponse('Die API hat ungültige Gruppen-Logbuchdaten geliefert.')
}

function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalidResponse()
  return value as Record<string, unknown>
}

function bigintText(value: unknown): string {
  if (typeof value !== 'string' || !uint64Regex.test(value) || BigInt(value) > 18446744073709551615n) {
    invalidResponse()
  }
  return value
}

function uint32(value: unknown, allowZero = false): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < (allowZero ? 0 : 1) || value > 4294967295) {
    invalidResponse()
  }
  return value
}

function wallClock(value: unknown): string {
  if (typeof value !== 'string' || !wallClockRegex.test(value)) invalidResponse()
  return value
}

export function mapMaterialGroupLogEntry(
  raw: unknown,
  organizationId: string,
  groupId: number,
): MaterialGroupLogEntryRecord {
  const row = asObject(raw)
  const sourceType = row.sourceType as MaterialGroupLogSourceType
  if (!allowedSourceTypes.has(sourceType)) invalidResponse()
  if (bigintText(row.organizationId) !== organizationId) invalidResponse()
  if (uint32(row.groupId) !== groupId) invalidResponse()
  const id = bigintText(row.id)
  const entryType = row.entryType as MaterialLogEntryType
  if (!allowedEntryTypes.has(entryType)) invalidResponse()
  if (typeof row.body !== 'string' || !row.body.trim()) invalidResponse()
  if (typeof row.authorName !== 'string' || !row.authorName.trim()) invalidResponse()
  if (typeof row.isPinned !== 'boolean' || typeof row.isResolved !== 'boolean') invalidResponse()
  const resolvedAt = row.resolvedAt == null ? null : wallClock(row.resolvedAt)
  if (row.isResolved !== (resolvedAt !== null)) invalidResponse()

  let materialId: number | null = null
  let materialName: string | null = null
  if (sourceType === 'material') {
    materialId = uint32(row.materialId)
    if (typeof row.materialName !== 'string' || !row.materialName.trim()) invalidResponse()
    materialName = row.materialName
  } else if (row.materialId != null || row.materialName != null) {
    invalidResponse()
  }

  const photoUrl = row.photoUrl === undefined || row.photoUrl === null
    ? null
    : isValidMaterialLogPhotoUrl(row.photoUrl)
      ? row.photoUrl
      : invalidResponse()
  const photoName = row.photoName === undefined || row.photoName === null
    ? null
    : typeof row.photoName === 'string' && row.photoName.length <= 255
      ? row.photoName
      : invalidResponse()
  const actionId = row.actionId === undefined || row.actionId === null
    ? null
    : bigintText(row.actionId)
  const materialStatus = row.materialStatus === undefined || row.materialStatus === null
    ? null
    : isMaterialLogIssueStatus(row.materialStatus)
      ? row.materialStatus
      : invalidResponse()

  return {
    sourceType,
    timelineId: `${sourceType}:${id}`,
    id,
    organizationId,
    groupId,
    materialId,
    materialName,
    authorUserId: row.authorUserId == null ? null : bigintText(row.authorUserId),
    authorName: row.authorName,
    entryType,
    materialStatus,
    body: row.body,
    isPinned: row.isPinned,
    isResolved: row.isResolved,
    resolvedAt,
    revision: uint32(row.revision),
    createdAt: wallClock(row.createdAt),
    updatedAt: wallClock(row.updatedAt),
    photoUrl,
    photoName,
    actionId,
  }
}

export function mapMaterialGroupLogFeed(
  payload: unknown,
  organizationId: string,
  groupId: number,
): MaterialGroupLogEntryRecord[] {
  const data = asObject(payload)
  if (bigintText(data.organizationId) !== organizationId) invalidResponse()
  if (uint32(data.groupId) !== groupId) invalidResponse()
  if (!Array.isArray(data.entries)) invalidResponse()
  const seen = new Set<string>()
  return data.entries.map((entry) => {
    const mapped = mapMaterialGroupLogEntry(entry, organizationId, groupId)
    if (seen.has(mapped.timelineId)) invalidResponse()
    seen.add(mapped.timelineId)
    return mapped
  })
}

const entryTypeToTimeline = {
  note: { type: 'note' as const, title: 'Notiz' },
  info: { type: 'note' as const, title: 'Hinweis' },
  check: { type: 'checked' as const, title: 'Geprüft & OK' },
  issue: { type: 'damage' as const, title: 'Mangel' },
}

export function toGroupTimelineEntry(record: MaterialGroupLogEntryRecord): MaterialLogEntry {
  const meta = entryTypeToTimeline[record.entryType]
  const title = record.entryType === 'issue' && record.materialStatus
    ? record.materialStatus
    : meta.title
  return {
    id: record.timelineId,
    type: meta.type,
    date: formatWallClockDateDe(record.createdAt),
    timestamp: record.createdAt,
    title,
    text: record.body,
    author: record.authorName,
    sourceLabel: record.sourceType === 'material' ? (record.materialName ?? undefined) : undefined,
    sourceId: record.sourceType === 'material' && record.materialId != null ? String(record.materialId) : undefined,
    ...(record.actionId ? { actionId: record.actionId } : {}),
    // Material entries are owned by the single material; editing/deleting their text stays there.
    // Resolving/pinning in the group delegates directly to the material log flags endpoint.
    readonly: record.sourceType === 'material' || record.entryType === 'info',
    pinned: record.isPinned,
    resolved: record.isResolved,
    resolvedAt: record.resolvedAt ? formatWallClockDateDe(record.resolvedAt) : undefined,
    photoUrl: record.photoUrl ?? null,
    photoName: record.photoName ?? null,
  }
}

export function createMaterialGroupLogSession(
  getContext: () => MaterialGroupLogContext | null,
  request: (context: MaterialGroupLogContext, signal: AbortSignal) => Promise<unknown>,
  publish: (state: MaterialGroupLogState) => void,
) {
  let generation = 0
  let controller: AbortController | undefined
  let state = emptyMaterialGroupLogState()
  let stateKey: string | null = null
  const keyOf = (context: MaterialGroupLogContext | null) =>
    context ? JSON.stringify([context.userId, context.organizationId, context.groupId]) : null

  function set(next: MaterialGroupLogState) {
    state = next
    publish(next)
  }

  function invalidate() {
    generation++
    controller?.abort()
    controller = undefined
    stateKey = null
    set(emptyMaterialGroupLogState())
  }

  async function reload(options?: { silent?: boolean }) {
    const context = getContext()
    const key = keyOf(context)
    const silent = options?.silent === true && stateKey === key && key !== null && state.status === 'ready'
    if (silent) {
      generation++
      controller?.abort()
      controller = undefined
    } else {
      invalidate()
    }
    if (!context || !key) return
    const ticket = generation
    const currentController = new AbortController()
    controller = currentController
    stateKey = key
    const isCurrent = () => {
      const next = getContext()
      return ticket === generation
        && !currentController.signal.aborted
        && next?.userId === context.userId
        && next.organizationId === context.organizationId
        && next.groupId === context.groupId
    }
    if (!silent) set({ status: 'loading', entries: [], error: '' })
    try {
      const payload = await request(context, currentController.signal)
      if (!isCurrent()) return
      const entries = mapMaterialGroupLogFeed(payload, context.organizationId, context.groupId)
      if (isCurrent()) set({ status: 'ready', entries, error: '' })
    } catch (error) {
      if (!isCurrent()) return
      const failure = error as { statusCode?: number; status?: number } | null
      const code = failure?.statusCode ?? failure?.status
      const fatal = [401, 403, 404].includes(code ?? 0) || error instanceof InvalidMaterialLogResponse
      if (!silent || fatal) {
        set({
          status: 'error',
          entries: [],
          error: materialLogErrorMessage(error, 'Das Gruppenlogbuch konnte nicht geladen werden.'),
        })
      }
    } finally {
      if (controller === currentController) controller = undefined
    }
  }

  return { reload, invalidate }
}

export {
  isMaterialLogRevisionConflict,
  mapComposerTypeToEntryType,
  materialLogErrorMessage,
  type MaterialLogFlagsPayload,
  type MaterialLogUpdatePayload,
}
