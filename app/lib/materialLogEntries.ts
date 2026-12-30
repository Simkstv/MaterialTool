import type { MaterialLogEntry } from '@/components/material/materialConfig'

export type MaterialLogEntryType = 'note' | 'info' | 'check' | 'issue'
export type MaterialLogIssueStatus = 'Beschädigt' | 'Defekt'

export const MAX_MATERIAL_LOG_PHOTO_BYTES = 5 * 1024 * 1024 // 5 MiB

export const ALLOWED_MATERIAL_LOG_PHOTO_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const

export type MaterialLogPhotoMimeType = typeof ALLOWED_MATERIAL_LOG_PHOTO_MIME_TYPES[number]

export interface MaterialLogPhotoUploadPayload {
  fileName: string
  contentType: MaterialLogPhotoMimeType
  base64Data: string
}

export interface MaterialLogContext {
  userId: string
  organizationId: string
  materialId: number
}

export interface MaterialLogEntryRecord {
  id: string
  organizationId: string
  materialId: number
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

export interface MaterialLogCreatePayload {
  entryType: MaterialLogEntryType
  materialStatus?: MaterialLogIssueStatus | null
  body: string
  isPinned?: boolean
  photo?: MaterialLogPhotoUploadPayload | null
}

export interface MaterialLogUpdatePayload {
  entryType?: MaterialLogEntryType
  materialStatus?: MaterialLogIssueStatus | null
  body: string
}

export interface MaterialLogFlagsPayload {
  isPinned?: boolean
  isResolved?: boolean
}

export interface MaterialLogState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  entries: MaterialLogEntryRecord[]
  nextBeforeId: string | null
  error: string
}

export const MATERIAL_LOG_ENTRY_TYPES: readonly MaterialLogEntryType[] = ['note', 'info', 'check', 'issue'] as const

const MAX_UINT32 = 4294967295
const MAX_UINT64 = 18446744073709551615n
const BIGINT_PATTERN = /^[1-9][0-9]{0,19}$/
const WALL_CLOCK_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}$/
const CONTROL_CHAR_PATTERN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/

const ENTRY_TYPE_SET = new Set<string>(MATERIAL_LOG_ENTRY_TYPES)
const ISSUE_STATUS_SET = new Set<string>(['Beschädigt', 'Defekt'])
const PHOTO_MIME_SET = new Set<string>(ALLOWED_MATERIAL_LOG_PHOTO_MIME_TYPES)
const SAFE_PHOTO_URL_PATTERN = /^\/api\/organizations\/[1-9][0-9]{0,19}\/(?:materials|material-groups)\/[1-9][0-9]{0,9}\/logs\/photos\/[1-9][0-9]{0,19}$/

const ENTRY_TYPE_UI_MAP: Record<MaterialLogEntryType, { type: MaterialLogEntry['type']; title: string }> = {
  note: { type: 'note', title: 'Notiz' },
  info: { type: 'note', title: 'Hinweis' },
  check: { type: 'checked', title: 'Geprüft & OK' },
  issue: { type: 'damage', title: 'Mangel' },
}

export class InvalidMaterialLogResponse extends Error {}

function invalidResponse(): never {
  throw new InvalidMaterialLogResponse('Die API hat ungültige oder fremde Logbucheinträge geliefert.')
}

function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalidResponse()
  return value as Record<string, unknown>
}

export function isBigIntId(value: unknown): value is string {
  return typeof value === 'string' && BIGINT_PATTERN.test(value) && BigInt(value) <= MAX_UINT64
}

function requireBigIntId(value: unknown): string {
  if (!isBigIntId(value)) invalidResponse()
  return value
}

export function isUint32Positive(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_UINT32
}

function requireWallClockTimestamp(value: unknown): string {
  if (typeof value !== 'string' || !WALL_CLOCK_PATTERN.test(value) || !Number.isFinite(Date.parse(value))) {
    invalidResponse()
  }
  return value
}

export function emptyMaterialLogState(): MaterialLogState {
  return { status: 'idle', entries: [], nextBeforeId: null, error: '' }
}

// Keep BIGINT organizationId and entry IDs as decimal strings in URLs.
export function materialLogsPath(organizationId: string, materialId: number): string {
  if (!isBigIntId(organizationId)) throw new Error('Ungültige Organisations-ID.')
  if (!isUint32Positive(materialId)) throw new Error('Ungültige Material-ID.')
  return `/api/organizations/${organizationId}/materials/${materialId}/logs`
}

export function materialLogEntryPath(organizationId: string, materialId: number, entryId: string): string {
  if (!isBigIntId(entryId)) throw new Error('Ungültige Logbuch-Eintrags-ID.')
  return `${materialLogsPath(organizationId, materialId)}/${entryId}`
}

export function materialLogRevisionQuery(revision: number): { revision: number } {
  if (!isUint32Positive(revision)) throw new Error('Ungültige Eintragsversion.')
  return { revision }
}

export function validMaterialLogBody(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false
  const trimmed = raw.trim()
  return trimmed.length >= 1 && trimmed.length <= 2000 && !CONTROL_CHAR_PATTERN.test(trimmed)
}

export function isMaterialLogEntryType(value: unknown): value is MaterialLogEntryType {
  return typeof value === 'string' && ENTRY_TYPE_SET.has(value)
}

export function isMaterialLogIssueStatus(value: unknown): value is MaterialLogIssueStatus {
  return typeof value === 'string' && ISSUE_STATUS_SET.has(value)
}

export function isValidMaterialLogPhotoUrl(value: unknown): value is string {
  return typeof value === 'string' && SAFE_PHOTO_URL_PATTERN.test(value)
}

export function inferMaterialLogPhotoMimeType(file: Pick<File, 'type' | 'name'>): MaterialLogPhotoMimeType | null {
  const mime = file.type?.trim().toLowerCase() ?? ''
  if (PHOTO_MIME_SET.has(mime)) return mime as MaterialLogPhotoMimeType
  const lowerName = file.name?.trim().toLowerCase() ?? ''
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg'
  if (lowerName.endsWith('.png')) return 'image/png'
  if (lowerName.endsWith('.webp')) return 'image/webp'
  return null
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const commaIndex = result.indexOf(',')
      if (commaIndex < 0) {
        reject(new Error('Das Foto konnte nicht gelesen werden.'))
        return
      }
      resolve(result.slice(commaIndex + 1))
    }
    reader.onerror = () => reject(new Error('Das Foto konnte nicht gelesen werden.'))
    reader.readAsDataURL(file)
  })
}

export async function fileToMaterialLogPhotoPayload(file: File): Promise<MaterialLogPhotoUploadPayload> {
  const contentType = inferMaterialLogPhotoMimeType(file)
  if (!contentType) {
    throw new Error('Nur JPEG-, PNG- und WebP-Fotos sind erlaubt.')
  }
  if (file.size <= 0) {
    throw new Error('Das ausgewählte Foto ist leer.')
  }
  if (file.size > MAX_MATERIAL_LOG_PHOTO_BYTES) {
    throw new Error('Das Foto darf maximal 5 MB groß sein.')
  }
  const base64Data = await readFileAsBase64(file)
  return {
    fileName: (file.name || 'logbuchfoto').slice(0, 255),
    contentType,
    base64Data,
  }
}

export function normalizeMaterialLogCreatePayload(payload: MaterialLogCreatePayload): MaterialLogCreatePayload {
  if (!isMaterialLogEntryType(payload.entryType)) {
    throw new Error('Ungültiger Eintragstyp.')
  }
  if (!validMaterialLogBody(payload.body)) {
    throw new Error('Der Logbuchtext muss zwischen 1 und 2000 Zeichen lang sein.')
  }
  const normalized: MaterialLogCreatePayload = {
    entryType: payload.entryType,
    body: payload.body.trim(),
    isPinned: Boolean(payload.isPinned),
  }
  if (payload.materialStatus !== undefined && payload.materialStatus !== null) {
    if (payload.entryType !== 'issue' || !isMaterialLogIssueStatus(payload.materialStatus)) {
      throw new Error('Ungültiger Schadensstatus.')
    }
    normalized.materialStatus = payload.materialStatus
  }
  if (payload.photo) {
    if (!PHOTO_MIME_SET.has(payload.photo.contentType)) {
      throw new Error('Nur JPEG-, PNG- und WebP-Fotos sind erlaubt.')
    }
    if (!payload.photo.base64Data || !payload.photo.fileName) {
      throw new Error('Die Fotodaten sind unvollständig.')
    }
    normalized.photo = {
      fileName: payload.photo.fileName.trim().slice(0, 255),
      contentType: payload.photo.contentType,
      base64Data: payload.photo.base64Data.trim(),
    }
  }
  return normalized
}

export function normalizeMaterialLogUpdatePayload(payload: MaterialLogUpdatePayload): MaterialLogUpdatePayload {
  if (payload.entryType !== undefined && !isMaterialLogEntryType(payload.entryType)) {
    throw new Error('Ungültiger Eintragstyp.')
  }
  if (!validMaterialLogBody(payload.body)) {
    throw new Error('Der Logbuchtext muss zwischen 1 und 2000 Zeichen lang sein.')
  }
  if (payload.materialStatus !== undefined && payload.materialStatus !== null) {
    if ((payload.entryType !== undefined && payload.entryType !== 'issue') || !isMaterialLogIssueStatus(payload.materialStatus)) {
      throw new Error('Ungültiger Schadensstatus.')
    }
  }
  return {
    ...(payload.entryType !== undefined ? { entryType: payload.entryType } : {}),
    ...(payload.materialStatus !== undefined && payload.materialStatus !== null
      ? { materialStatus: payload.materialStatus }
      : {}),
    body: payload.body.trim(),
  }
}

export function normalizeMaterialLogFlagsPayload(payload: MaterialLogFlagsPayload): MaterialLogFlagsPayload {
  const hasPinned = typeof payload.isPinned === 'boolean'
  const hasResolved = typeof payload.isResolved === 'boolean'
  if (!hasPinned && !hasResolved) {
    throw new Error('Mindestens eine Markierung muss angegeben werden.')
  }
  return {
    ...(hasPinned ? { isPinned: payload.isPinned } : {}),
    ...(hasResolved ? { isResolved: payload.isResolved } : {}),
  }
}

export function mapComposerTypeToEntryType(type: 'note' | 'checked' | 'damage', title?: string): MaterialLogEntryType {
  if (type === 'checked') return 'check'
  if (type === 'damage') return 'issue'
  if (title === 'Hinweis') return 'info'
  return 'note'
}

// Keep DATETIME(6) wall-clock values as stored; no timezone offset is invented.
export function formatWallClockDateDe(stamp: string): string {
  return `${stamp.slice(8, 10)}.${stamp.slice(5, 7)}.${stamp.slice(0, 4)} · ${stamp.slice(11, 16)}`
}

export function mapMaterialLogEntry(raw: unknown, context: MaterialLogContext): MaterialLogEntryRecord {
  const item = asObject(raw)
  const id = requireBigIntId(item.id)
  const organizationId = requireBigIntId(item.organizationId)
  if (organizationId !== context.organizationId || item.materialId !== context.materialId) {
    invalidResponse()
  }
  const authorUserId = item.authorUserId === null ? null : requireBigIntId(item.authorUserId)
  if (typeof item.authorName !== 'string' || item.authorName.length > 201) invalidResponse()
  if (!isMaterialLogEntryType(item.entryType)) invalidResponse()
  if (typeof item.body !== 'string' || !validMaterialLogBody(item.body)) invalidResponse()
  if (typeof item.isPinned !== 'boolean' || typeof item.isResolved !== 'boolean') invalidResponse()
  if (!isUint32Positive(item.revision)) invalidResponse()

  let resolvedAt: string | null = null
  if (item.isResolved) {
    resolvedAt = requireWallClockTimestamp(item.resolvedAt)
  }
  else if (item.resolvedAt !== null) {
    invalidResponse()
  }

  const photoUrl = item.photoUrl === undefined || item.photoUrl === null
    ? null
    : isValidMaterialLogPhotoUrl(item.photoUrl)
      ? item.photoUrl
      : invalidResponse()
  const photoName = item.photoName === undefined || item.photoName === null
    ? null
    : typeof item.photoName === 'string' && item.photoName.length <= 255
      ? item.photoName
      : invalidResponse()
  const actionId = item.actionId === undefined || item.actionId === null
    ? null
    : isBigIntId(item.actionId)
      ? item.actionId
      : invalidResponse()
  const materialStatus = item.materialStatus === undefined || item.materialStatus === null
    ? null
    : isMaterialLogIssueStatus(item.materialStatus)
      ? item.materialStatus
      : invalidResponse()

  return {
    id,
    organizationId,
    materialId: context.materialId,
    authorUserId,
    authorName: item.authorName || 'Unbekannt',
    entryType: item.entryType,
    materialStatus,
    body: item.body,
    isPinned: item.isPinned,
    isResolved: item.isResolved,
    resolvedAt,
    revision: item.revision,
    createdAt: requireWallClockTimestamp(item.createdAt),
    updatedAt: requireWallClockTimestamp(item.updatedAt),
    photoUrl,
    photoName,
    actionId,
  }
}

export function mapMaterialLogPage(payload: unknown, context: MaterialLogContext, beforeId: string | null): {
  entries: MaterialLogEntryRecord[]
  nextBeforeId: string | null
} {
  const page = asObject(payload)
  if (requireBigIntId(page.organizationId) !== context.organizationId
    || page.materialId !== context.materialId
    || !Array.isArray(page.entries)
    || page.entries.length > 100) {
    invalidResponse()
  }

  let previous = beforeId ? BigInt(requireBigIntId(beforeId)) : undefined
  const entries = page.entries.map((raw) => {
    const entry = mapMaterialLogEntry(raw, context)
    if (previous !== undefined && BigInt(entry.id) >= previous) invalidResponse()
    previous = BigInt(entry.id)
    return entry
  })

  const nextBeforeId = page.nextBeforeId === null ? null : requireBigIntId(page.nextBeforeId)
  if (nextBeforeId !== null && (entries.length !== 100 || entries.at(-1)?.id !== nextBeforeId)) {
    invalidResponse()
  }
  return { entries, nextBeforeId }
}

export function toTimelineLogEntry(
  entry: MaterialLogEntryRecord,
  options: { canModifyBody: boolean },
): MaterialLogEntry {
  const mapped = ENTRY_TYPE_UI_MAP[entry.entryType]
  const title = entry.entryType === 'issue' && entry.materialStatus
    ? entry.materialStatus
    : mapped.title
  return {
    id: entry.id,
    type: mapped.type,
    date: formatWallClockDateDe(entry.createdAt),
    timestamp: entry.createdAt,
    title,
    text: entry.body,
    author: entry.authorName,
    ...(entry.actionId ? { actionId: entry.actionId } : {}),
    // Always pass an explicit boolean so unpinned issues stay unpinned in MaterialTimelineLog/isEntryPinned.
    pinned: entry.isPinned,
    resolved: entry.isResolved,
    resolvedAt: entry.resolvedAt ?? undefined,
    readonly: !options.canModifyBody || entry.entryType === 'info',
    photoUrl: entry.photoUrl ?? null,
    photoName: entry.photoName ?? null,
  }
}

export function isMaterialLogRevisionConflict(error: unknown): boolean {
  const failure = error as { statusCode?: number; status?: number; data?: { errorCode?: string } } | null
  const code = failure?.statusCode ?? failure?.status
  const errorCode = failure?.data?.errorCode
  return code === 409
    && (errorCode === 'MATERIAL_LOG_REVISION_CONFLICT' || errorCode === 'MATERIAL_GROUP_LOG_REVISION_CONFLICT')
}

export function materialLogErrorMessage(
  error: unknown,
  fallback = 'Das Logbuch konnte nicht verarbeitet werden. Bitte versuche es erneut.',
): string {
  if (error instanceof InvalidMaterialLogResponse) return error.message
  const failure = error as { statusCode?: number; status?: number; data?: { errorCode?: string } } | null
  switch (failure?.statusCode ?? failure?.status) {
    case 400: return 'Bitte prüfe den Logbucheintrag.'
    case 401: return 'Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.'
    case 403: return 'Du hast keine Berechtigung für diese Logbuch-Aktion.'
    case 404: return 'Der Eintrag oder das Material ist nicht mehr verfügbar.'
    case 409:
      if (
        failure?.data?.errorCode === 'MATERIAL_LOG_REVISION_CONFLICT'
        || failure?.data?.errorCode === 'MATERIAL_GROUP_LOG_REVISION_CONFLICT'
      ) {
        return 'Der Logbucheintrag wurde zwischenzeitlich geändert. Das Logbuch wurde aktualisiert.'
      }
      return 'Konflikt beim Speichern des Logbucheintrags. Bitte lade das Logbuch neu.'
    case 413: return 'Das Foto darf maximal 5 MB groß sein.'
    default: return fallback
  }
}

function contextKey(context: MaterialLogContext | null): string | null {
  return context ? JSON.stringify([context.userId, context.organizationId, context.materialId]) : null
}

function sortEntriesDesc(entries: MaterialLogEntryRecord[]): MaterialLogEntryRecord[] {
  return [...entries].sort((a, b) => {
    const aId = BigInt(a.id)
    const bId = BigInt(b.id)
    if (aId === bId) return 0
    return bId > aId ? 1 : -1
  })
}

// Generation counter + identity/org/material comparison protect against stale responses
// even if fetch ignores AbortSignal.
export function createMaterialLogSession(
  getContext: () => MaterialLogContext | null,
  request: (context: MaterialLogContext, beforeId: string | null, signal: AbortSignal) => Promise<unknown>,
  publish: (state: MaterialLogState) => void,
) {
  let generation = 0
  let controller: AbortController | undefined
  let state = emptyMaterialLogState()
  let stateKey: string | null = null

  function set(next: MaterialLogState) {
    state = next
    publish(next)
  }

  function invalidate() {
    generation++
    controller?.abort()
    controller = undefined
    stateKey = null
    set(emptyMaterialLogState())
  }

  function currentKeyMatches(key: string): boolean {
    return stateKey === key && contextKey(getContext()) === key
  }

  async function load(older = false) {
    const context = getContext()
    const key = contextKey(context)
    if (!older || stateKey !== key) invalidate()
    if (!context || !key) return
    if (older && (controller || !state.nextBeforeId || stateKey !== key)) return

    const beforeId = older ? state.nextBeforeId : null
    const snapshot = state
    const ticket = ++generation
    const active = new AbortController()
    controller = active
    stateKey = key

    const current = () => generation === ticket && contextKey(getContext()) === key && !active.signal.aborted
    set({ ...snapshot, status: 'loading', error: '' })
    try {
      const payload = await request(context, beforeId, active.signal)
      if (!current()) return
      const result = mapMaterialLogPage(payload, context, beforeId)
      if (current()) {
        set({
          status: 'ready',
          entries: older ? [...snapshot.entries, ...result.entries] : result.entries,
          nextBeforeId: result.nextBeforeId,
          error: '',
        })
      }
    }
    catch (error) {
      if (!current()) return
      const failure = error as { statusCode?: number; status?: number } | null
      const code = failure?.statusCode ?? failure?.status
      const retain = older && ![401, 403, 404].includes(code ?? 0) && !(error instanceof InvalidMaterialLogResponse)
      set({ ...(retain ? snapshot : emptyMaterialLogState()), status: 'error', error: materialLogErrorMessage(error) })
    }
    finally {
      if (controller === active) controller = undefined
    }
  }

  function upsert(entry: MaterialLogEntryRecord, expectedKey: string) {
    if (!currentKeyMatches(expectedKey)) return
    const next = state.entries.filter(item => item.id !== entry.id)
    next.push(entry)
    set({
      ...state,
      status: state.status === 'idle' ? 'ready' : state.status,
      entries: sortEntriesDesc(next),
      error: '',
    })
  }

  function remove(entryId: string, expectedKey: string) {
    if (!currentKeyMatches(expectedKey)) return
    set({
      ...state,
      entries: state.entries.filter(item => item.id !== entryId),
      error: '',
    })
  }

  return {
    invalidate,
    reload: () => load(false),
    loadOlder: () => load(true),
    upsert,
    remove,
    getContextKey: () => contextKey(getContext()),
    isCurrentKey: (key: string) => contextKey(getContext()) === key,
  }
}
