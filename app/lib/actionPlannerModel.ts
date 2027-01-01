import type { PlanerAttachmentKind } from '@/components/aktionen/PlanerAttachments.vue'

function formatAttachmentBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
}

export type PlannerBlockType = 'Programm' | 'Essen' | 'Neutral'

export interface PlannerScopeContext {
  userId: string
  organizationId: string
  actionId: string
}

export interface PlannerDayModel {
  id: string
  isoDate: string
  label: string
  shortLabel: string
  date: string
  dayNumber: number
  year: number
  month: number
  day: number
}

export interface PlannerDateRange {
  startDate: string
  endDate: string
}

export interface PlannerParticipantSummary {
  participantsCount: number | null
  helpersCount: number | null
  totalPortions: number
}

export interface PlannerBlockPerson {
  userId: string
  name: string
  shortName: string
  initials: string
  avatarKey: string | null
}

export interface PlannerBlockMaterial {
  materialId: number
  name: string
  category: string
  quantity: number
  totalStock: number
  isArchived: boolean
}

export interface PlannerBlockCustomMaterial {
  id: string
  name: string
  quantity: number
}

export interface PlannerBlockRecipe {
  id: string
  name: string
}

export interface PlannerBlockAttachmentDto {
  id: string
  kind: 'file' | 'link'
  fileName: string
  contentType: string
  byteSize: number | null
  externalUrl: string | null
  thumbnailUrl: string | null
  uploadedByUserId: string | null
  uploadedByName: string
  revision: number
  createdAt: string
}

export interface PlannerBlockAttachmentMutationResult {
  attachment: PlannerBlockAttachmentDto
  blockRevision: number
}

export interface PlannerRevisionResult {
  blockId: string
  revision: number
}

export interface PlannerBlockDto {
  id: string
  organizationId: string
  actionId: string
  blockDate: string
  startMinutes: number
  endMinutes: number
  title: string
  blockType: PlannerBlockType
  workgroupId: string | null
  recipeId: string | null
  recipeName: string | null
  recipeIds: string[]
  recipes: PlannerBlockRecipe[]
  /** Diese Mahlzeit braucht kein Rezept */
  noRecipe: boolean
  notesHtml: string | null
  preferredCol: number | null
  revision: number
  createdAt: string
  updatedAt: string
  people: PlannerBlockPerson[]
  materials: PlannerBlockMaterial[]
  customMaterials: PlannerBlockCustomMaterial[]
  attachments: PlannerBlockAttachmentDto[]
}

/** Von Hand gesetzter Stand eines Tages; geht den Blöcken vor */
export interface PlannerDayState {
  date: string
  isDone: boolean
}

export interface PlannerResponseDto {
  organizationId: string
  actionId: string
  dateRange: PlannerDateRange | null
  participantSummary: PlannerParticipantSummary | null
  blocks: PlannerBlockDto[]
  dayStates: PlannerDayState[]
}

export interface PlannerPersonOptionDto {
  id: string
  name: string
  shortName: string
  email: string
  initials: string
  avatarKey: string | null
  roleLabel: string | null
}

export interface PlannerMaterialBookingConflict {
  blockId: string
  actionId: string
  blockTitle: string
  blockDate: string
  startMinutes: number
  endMinutes: number
  quantity: number
  sameAction: boolean
}

export interface PlannerMaterialAvailability {
  materialId: number
  name: string
  category: string
  totalStock: number
  bookedQuantity: number
  availableQuantity: number
  isOverbooked: boolean
  isArchived: boolean
  bookings: PlannerMaterialBookingConflict[]
}

export interface PlannerAvailabilityResponse {
  organizationId: string
  actionId: string
  startDate: string
  endDate: string
  materials: PlannerMaterialAvailability[]
}

export interface PlannerMaterialWriteItem {
  materialId: number
  quantity: number
}

export interface PlannerCustomMaterialWriteItem {
  name: string
  quantity: number
}

export interface PlannerAttachmentUploadPayload {
  fileName: string
  contentType: string
  contentBase64: string
}

export interface PlannerAttachmentLinkPayload {
  url: string
  title?: string
  thumbnailUrl?: string | null
}

export interface PlannerBlockWritePayload {
  blockDate: string
  startMinutes: number
  endMinutes: number
  title: string
  blockType: PlannerBlockType
  workgroupId?: string | null
  recipeId?: string | null
  recipeIds?: string[]
  noRecipe?: boolean
  notesHtml?: string | null
  preferredCol?: number | null
  revision?: number
  peopleUserIds: string[]
  materials: PlannerMaterialWriteItem[]
  customMaterials?: PlannerCustomMaterialWriteItem[]
}

export interface PlannerBlockMovePayload {
  blockDate: string
  startMinutes: number
  endMinutes: number
  preferredCol?: number | null
  revision: number
}

export interface PlannerReadState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  data: PlannerResponseDto | null
  error: string
}

export const emptyPlannerReadState = (): PlannerReadState => ({
  status: 'idle',
  data: null,
  error: '',
})

export const MAX_PLANNER_ATTACHMENT_BYTES = 5 * 1024 * 1024 // 5 MB

const MAX_UINT64 = 18446744073709551615n
const MAX_UINT32 = 4294967295
const MAX_PLANNER_DAYS = 366
const MAX_TITLE_LENGTH = 160
const MAX_NOTES_LENGTH = 20_000
const MAX_PEOPLE_PER_BLOCK = 100
const MAX_MATERIALS_PER_BLOCK = 200
const MAX_CUSTOM_MATERIALS_PER_BLOCK = 100
const MAX_CUSTOM_MATERIAL_NAME_LENGTH = 160
const MAX_RECIPES_PER_BLOCK = 50
const MAX_MATERIAL_QUANTITY = 1_000_000
const MAX_PREFERRED_COL = 20

const BLOCK_TYPES = new Set<PlannerBlockType>(['Programm', 'Essen', 'Neutral'])
const GERMAN_WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'] as const
const GERMAN_WEEKDAYS_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] as const
const GERMAN_MONTHS_SHORT = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'] as const
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const POSITIVE_UINT64_RE = /^[1-9][0-9]{0,19}$/

export class InvalidPlannerResponseError extends Error {}
export class InvalidPlannerInputError extends Error {}

function invalidResponse(message = 'Die API hat ungültige oder nicht zu dieser Aktion gehörende Planerdaten geliefert.'): never {
  throw new InvalidPlannerResponseError(message)
}

function invalidInput(message: string): never {
  throw new InvalidPlannerInputError(message)
}

export function isUnsignedBigIntId(value: string): boolean {
  return POSITIVE_UINT64_RE.test(value) && BigInt(value) <= MAX_UINT64
}

// Keep unsigned BIGINT IDs strictly as decimal strings — never coerce through JS Number.
export function assertUnsignedBigIntId(value: string, label = 'ID'): string {
  if (typeof value !== 'string' || !isUnsignedBigIntId(value)) {
    invalidInput(`Ungültige ${label}.`)
  }
  return value
}

export function actionPlannerBasePath(organizationId: string, actionId: string): string {
  const org = assertUnsignedBigIntId(organizationId, 'Organisations-ID')
  const action = assertUnsignedBigIntId(actionId, 'Aktions-ID')
  return `/api/organizations/${org}/actions/${action}/planner`
}

export function plannerAttachmentDownloadUrl(
  organizationId: string,
  actionId: string,
  blockId: string,
  attachmentId: string,
): string {
  const safeBlockId = assertUnsignedBigIntId(blockId, 'Planerblock-ID')
  const safeAttachmentId = assertUnsignedBigIntId(attachmentId, 'Anhang-ID')
  return `${actionPlannerBasePath(organizationId, actionId)}/blocks/${safeBlockId}/attachments/${safeAttachmentId}`
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const commaIdx = result.indexOf(',')
      if (commaIdx === -1) {
        reject(new Error('Die Datei konnte nicht kodiert werden.'))
        return
      }
      resolve(result.slice(commaIdx + 1))
    }
    reader.onerror = () => reject(new Error('Die Datei konnte nicht gelesen werden.'))
    reader.readAsDataURL(file)
  })
}

export function inferAttachmentMimeType(file: File): string {
  if (file.type && file.type.trim().length > 0) return file.type.trim().toLowerCase()
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  switch (ext) {
    case 'pdf': return 'application/pdf'
    case 'jpg':
    case 'jpeg': return 'image/jpeg'
    case 'png': return 'image/png'
    case 'webp': return 'image/webp'
    case 'gif': return 'image/gif'
    case 'txt': return 'text/plain'
    case 'csv': return 'text/csv'
    case 'md': return 'text/markdown'
    case 'doc': return 'application/msword'
    case 'docx': return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    case 'xls': return 'application/vnd.ms-excel'
    case 'xlsx': return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    case 'ppt': return 'application/vnd.ms-powerpoint'
    case 'pptx': return 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    case 'odt': return 'application/vnd.oasis.opendocument.text'
    case 'ods': return 'application/vnd.oasis.opendocument.spreadsheet'
    case 'odp': return 'application/vnd.oasis.opendocument.presentation'
    default: return ''
  }
}

export function resolvePlannerAttachmentUiMeta(
  att: PlannerBlockAttachmentDto,
  organizationId: string,
  actionId: string,
  blockId: string,
): {
  id: string
  name: string
  ext: string
  sizeLabel: string
  uploadedBy: string
  url: string
  kind: PlanerAttachmentKind
  thumbnailUrl?: string
  revision: number
} {
  if (att.kind === 'link') {
    const rawUrl = att.externalUrl ?? ''
    const linkKind = classifyLinkUrl(rawUrl)
    return {
      id: att.id,
      name: att.fileName,
      ext: linkKind.ext,
      sizeLabel: linkKind.kind.startsWith('google-') ? 'Google Drive' : 'Link',
      uploadedBy: att.uploadedByName,
      url: rawUrl,
      kind: linkKind.kind,
      thumbnailUrl: att.thumbnailUrl ?? undefined,
      revision: att.revision,
    }
  }

  const parts = att.fileName.split('.')
  const ext = parts.length > 1 ? (parts.pop()?.toLowerCase() ?? 'dat') : 'dat'
  const lowerType = att.contentType.toLowerCase()
  const kind: PlanerAttachmentKind = lowerType.startsWith('image/')
    ? 'image'
    : lowerType === 'application/pdf' || ext === 'pdf'
      ? 'pdf'
      : 'file'

  return {
    id: att.id,
    name: att.fileName,
    ext,
    sizeLabel: att.byteSize != null ? formatAttachmentBytes(att.byteSize) : '',
    uploadedBy: att.uploadedByName,
    url: plannerAttachmentDownloadUrl(organizationId, actionId, blockId, att.id),
    kind,
    revision: att.revision,
  }
}

function classifyLinkUrl(rawUrl: string): { kind: PlanerAttachmentKind; ext: string } {
  try {
    const parsed = new URL(rawUrl)
    const host = parsed.hostname.toLowerCase()
    const path = parsed.pathname
    if (host.includes('docs.google.com') && /\/spreadsheets\/d\//.test(path)) return { kind: 'google-sheet', ext: 'sheet' }
    if (host.includes('docs.google.com') && /\/document\/d\//.test(path)) return { kind: 'google-doc', ext: 'doc' }
    if (host.includes('docs.google.com') && /\/presentation\/d\//.test(path)) return { kind: 'google-slide', ext: 'slide' }
    if (host.includes('drive.google.com') && path.includes('/folders/')) return { kind: 'google-folder', ext: 'folder' }
    if (host.includes('drive.google.com') && (/\/file\/d\//.test(path) || parsed.searchParams.has('id'))) {
      return { kind: 'google-drive', ext: 'drive' }
    }
  }
  catch {
    // Fall through to generic link
  }
  return { kind: 'link', ext: 'link' }
}

function parseIsoDateUtc(value: string): { year: number; month: number; day: number; ms: number } | null {
  if (typeof value !== 'string') return null
  const match = ISO_DATE_RE.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const ms = Date.UTC(year, month - 1, day)
  const check = new Date(ms)
  if (check.getUTCFullYear() !== year || check.getUTCMonth() + 1 !== month || check.getUTCDate() !== day) {
    return null
  }
  return { year, month, day, ms }
}

export function isIsoDate(value: string): boolean {
  return parseIsoDateUtc(value) !== null
}

function formatIsoDateUtc(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, '0')
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function generatePlannerDays(startDate: string, endDate: string): PlannerDayModel[] {
  const start = parseIsoDateUtc(startDate)
  const end = parseIsoDateUtc(endDate)
  if (!start || !end) invalidInput('Start- und Enddatum müssen im Format JJJJ-MM-TT angegeben werden.')
  if (end.ms < start.ms) invalidInput('Das Enddatum darf nicht vor dem Startdatum liegen.')

  const dayMs = 86_400_000
  const count = Math.round((end.ms - start.ms) / dayMs) + 1
  if (count > MAX_PLANNER_DAYS) invalidInput(`Der Aktionszeitraum darf höchstens ${MAX_PLANNER_DAYS} Tage umfassen.`)

  const days: PlannerDayModel[] = []
  for (let i = 0; i < count; i++) {
    const current = new Date(start.ms + i * dayMs)
    const isoDate = formatIsoDateUtc(current)
    const weekday = current.getUTCDay()
    const year = current.getUTCFullYear()
    const month = current.getUTCMonth() + 1
    const day = current.getUTCDate()
    days.push({
      id: isoDate,
      isoDate,
      label: GERMAN_WEEKDAYS[weekday] ?? '',
      shortLabel: GERMAN_WEEKDAYS_SHORT[weekday] ?? '',
      date: `${day}. ${GERMAN_MONTHS_SHORT[month - 1] ?? ''}`.trim(),
      dayNumber: i + 1,
      year,
      month,
      day,
    })
  }
  return days
}

function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalidResponse()
  return value as Record<string, unknown>
}

function asString(value: unknown): string {
  if (typeof value !== 'string') invalidResponse()
  return value
}

function asOptionalString(value: unknown): string | null {
  return value == null ? null : asString(value)
}

function asBigIntString(value: unknown): string {
  if (typeof value === 'string' && isUnsignedBigIntId(value)) return value
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value)
  return invalidResponse()
}

function asOptionalBigIntString(value: unknown): string | null {
  return value == null ? null : asBigIntString(value)
}

function asUInt32(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_UINT32) invalidResponse()
  return value
}

function asBoolean(value: unknown): boolean {
  if (typeof value !== 'boolean') invalidResponse()
  return value
}

const DAY_START_MINUTES = 9 * 60
const DAY_END_MINUTES = 20 * 60
const MAX_DAY_GAP_MINUTES = 3 * 60

/**
 * Ist der Tag durchgeplant? Gleiche Regel wie `ActionTaskRules` im Backend: zwischen 9 und 20 Uhr keine Lücke
 * über drei Stunden; am Anreisetag zählt die Zeit ab dem ersten, am Abreisetag die bis zum letzten Block.
 */
export function isPlannerDayFilled(
  dayBlocks: readonly { startMinutes: number, endMinutes: number }[],
  position: { isFirst: boolean, isLast: boolean },
): boolean {
  if (position.isFirst && position.isLast) return dayBlocks.length >= 2
  const blocks = [...dayBlocks].sort((a, b) => a.startMinutes - b.startMinutes)
  const first = blocks[0]
  if (!first) return false
  let covered = position.isFirst ? Math.max(DAY_START_MINUTES, first.startMinutes) : DAY_START_MINUTES
  const until = position.isLast
    ? Math.min(DAY_END_MINUTES, Math.max(...blocks.map(block => block.endMinutes)))
    : DAY_END_MINUTES
  for (const block of blocks) {
    if (Math.min(block.startMinutes, until) - covered > MAX_DAY_GAP_MINUTES) return false
    covered = Math.max(covered, block.endMinutes)
  }
  return until - covered <= MAX_DAY_GAP_MINUTES
}

function asBlockType(value: unknown): PlannerBlockType {
  const raw = asString(value) as PlannerBlockType
  if (!BLOCK_TYPES.has(raw)) invalidResponse()
  return raw
}

function mapBlockPerson(value: unknown): PlannerBlockPerson {
  const raw = asObject(value)
  return {
    userId: asBigIntString(raw.userId),
    name: asString(raw.name),
    shortName: asString(raw.shortName),
    initials: asString(raw.initials),
    avatarKey: asOptionalString(raw.avatarKey),
  }
}

function mapBlockMaterial(value: unknown): PlannerBlockMaterial {
  const raw = asObject(value)
  const materialId = asUInt32(raw.materialId)
  const quantity = asUInt32(raw.quantity)
  if (!materialId || !quantity) invalidResponse()
  return {
    materialId,
    name: asString(raw.name),
    category: asString(raw.category),
    quantity,
    totalStock: asUInt32(raw.totalStock),
    isArchived: asBoolean(raw.isArchived),
  }
}

function mapBlockCustomMaterial(value: unknown): PlannerBlockCustomMaterial {
  const raw = asObject(value)
  const quantity = asUInt32(raw.quantity)
  if (!quantity) invalidResponse()
  return {
    id: asBigIntString(raw.id),
    name: asString(raw.name),
    quantity,
  }
}

function mapBlockRecipe(value: unknown): PlannerBlockRecipe {
  const raw = asObject(value)
  return {
    id: asBigIntString(raw.id),
    name: asString(raw.name),
  }
}

export function mapPlannerAttachment(value: unknown): PlannerBlockAttachmentDto {
  const raw = asObject(value)
  const kind = asString(raw.kind)
  if (kind !== 'file' && kind !== 'link') invalidResponse()
  const revision = asUInt32(raw.revision)
  if (!revision) invalidResponse()
  return {
    id: asBigIntString(raw.id),
    kind,
    fileName: asString(raw.fileName),
    contentType: asString(raw.contentType),
    byteSize: raw.byteSize == null ? null : asUInt32(raw.byteSize),
    externalUrl: asOptionalString(raw.externalUrl),
    thumbnailUrl: asOptionalString(raw.thumbnailUrl),
    uploadedByUserId: asOptionalBigIntString(raw.uploadedByUserId),
    uploadedByName: asString(raw.uploadedByName),
    revision,
    createdAt: asString(raw.createdAt),
  }
}

export function mapPlannerAttachmentMutationResult(value: unknown): PlannerBlockAttachmentMutationResult {
  const raw = asObject(value)
  const blockRevision = asUInt32(raw.blockRevision)
  if (!blockRevision) invalidResponse()
  return {
    attachment: mapPlannerAttachment(raw.attachment),
    blockRevision,
  }
}

export function mapPlannerRevisionResult(value: unknown): PlannerRevisionResult {
  const raw = asObject(value)
  const revision = asUInt32(raw.revision)
  if (!revision) invalidResponse()
  return {
    blockId: asBigIntString(raw.blockId),
    revision,
  }
}

export function mapPlannerBlock(
  payload: unknown,
  organizationId: string,
  actionId: string,
): PlannerBlockDto {
  assertUnsignedBigIntId(organizationId, 'Organisations-ID')
  assertUnsignedBigIntId(actionId, 'Aktions-ID')
  const raw = asObject(payload)
  if (asBigIntString(raw.organizationId) !== organizationId) invalidResponse()
  if (asBigIntString(raw.actionId) !== actionId) invalidResponse()

  const blockDate = asString(raw.blockDate)
  if (!isIsoDate(blockDate)) invalidResponse()

  const startMinutes = asUInt32(raw.startMinutes)
  const endMinutes = asUInt32(raw.endMinutes)
  if (startMinutes >= 1440 || endMinutes <= 0 || endMinutes > 1440 || startMinutes >= endMinutes) {
    invalidResponse()
  }

  const revision = asUInt32(raw.revision)
  if (!revision) invalidResponse()

  const preferredCol = raw.preferredCol == null ? null : asUInt32(raw.preferredCol)
  if (!Array.isArray(raw.people) || !Array.isArray(raw.materials)) invalidResponse()

  const recipeId = asOptionalBigIntString(raw.recipeId)
  const recipeIds = Array.isArray(raw.recipeIds)
    ? Array.from(new Set(raw.recipeIds.map(asBigIntString)))
    : (recipeId ? [recipeId] : [])
  const recipes = Array.isArray(raw.recipes)
    ? raw.recipes.map(mapBlockRecipe)
    : []
  const customMaterials = Array.isArray(raw.customMaterials)
    ? raw.customMaterials.map(mapBlockCustomMaterial)
    : []
  const attachments = Array.isArray(raw.attachments)
    ? raw.attachments.map(mapPlannerAttachment)
    : []

  return {
    id: asBigIntString(raw.id),
    organizationId,
    actionId,
    blockDate,
    startMinutes,
    endMinutes,
    title: asString(raw.title),
    blockType: asBlockType(raw.blockType),
    workgroupId: asOptionalBigIntString(raw.workgroupId),
    recipeId: recipeIds[0] ?? recipeId,
    recipeName: asOptionalString(raw.recipeName),
    recipeIds,
    recipes,
    noRecipe: raw.noRecipe === true,
    notesHtml: asOptionalString(raw.notesHtml),
    preferredCol,
    revision,
    createdAt: asString(raw.createdAt),
    updatedAt: asString(raw.updatedAt),
    people: raw.people.map(mapBlockPerson),
    materials: raw.materials.map(mapBlockMaterial),
    customMaterials,
    attachments,
  }
}

export function mapPlannerResponse(
  payload: unknown,
  organizationId: string,
  actionId: string,
): PlannerResponseDto {
  assertUnsignedBigIntId(organizationId, 'Organisations-ID')
  assertUnsignedBigIntId(actionId, 'Aktions-ID')
  const raw = asObject(payload)
  if (asBigIntString(raw.organizationId) !== organizationId) invalidResponse()
  if (asBigIntString(raw.actionId) !== actionId) invalidResponse()
  if (!Array.isArray(raw.blocks)) invalidResponse()

  let dateRange: PlannerDateRange | null = null
  if (raw.dateRange != null) {
    const rangeObj = asObject(raw.dateRange)
    const startDate = asString(rangeObj.startDate)
    const endDate = asString(rangeObj.endDate)
    if (!isIsoDate(startDate) || !isIsoDate(endDate) || endDate < startDate) invalidResponse()
    dateRange = { startDate, endDate }
  }

  let participantSummary: PlannerParticipantSummary | null = null
  if (raw.participantSummary != null) {
    const sumObj = asObject(raw.participantSummary)
    const participantsCount = sumObj.participantsCount == null ? null : asUInt32(sumObj.participantsCount)
    const helpersCount = sumObj.helpersCount == null ? null : asUInt32(sumObj.helpersCount)
    const totalPortions = asUInt32(sumObj.totalPortions)
    participantSummary = { participantsCount, helpersCount, totalPortions }
  }

  const seenIds = new Set<string>()
  const blocks = raw.blocks.map(item => {
    const mapped = mapPlannerBlock(item, organizationId, actionId)
    if (seenIds.has(mapped.id)) invalidResponse()
    seenIds.add(mapped.id)
    return mapped
  })

  // Ein älterer Server schickt noch keine Tage mit.
  const dayStates = Array.isArray(raw.dayStates)
    ? raw.dayStates.map((item) => {
        const state = asObject(item)
        const date = asString(state.date)
        if (!isIsoDate(date)) invalidResponse()
        return { date, isDone: asBoolean(state.isDone) }
      })
    : []

  return {
    organizationId,
    actionId,
    dateRange,
    participantSummary,
    blocks,
    dayStates,
  }
}

export function mapPlannerPeople(payload: unknown): PlannerPersonOptionDto[] {
  if (!Array.isArray(payload)) invalidResponse()
  const seen = new Set<string>()
  return payload.map(item => {
    const raw = asObject(item)
    const id = asBigIntString(raw.id)
    if (seen.has(id)) invalidResponse()
    seen.add(id)
    return {
      id,
      name: asString(raw.name),
      shortName: asString(raw.shortName),
      email: asString(raw.email),
      initials: asString(raw.initials),
      avatarKey: asOptionalString(raw.avatarKey),
      roleLabel: asOptionalString(raw.roleLabel),
    }
  })
}

export function mapPlannerAvailability(
  payload: unknown,
  organizationId: string,
  actionId: string,
): PlannerAvailabilityResponse {
  assertUnsignedBigIntId(organizationId, 'Organisations-ID')
  assertUnsignedBigIntId(actionId, 'Aktions-ID')
  const raw = asObject(payload)
  if (asBigIntString(raw.organizationId) !== organizationId) invalidResponse()
  if (asBigIntString(raw.actionId) !== actionId) invalidResponse()

  const startDate = asString(raw.startDate)
  const endDate = asString(raw.endDate)
  if (!isIsoDate(startDate) || !isIsoDate(endDate) || endDate < startDate) invalidResponse()
  if (!Array.isArray(raw.materials)) invalidResponse()

  const materials = raw.materials.map(entry => {
    const item = asObject(entry)
    const materialId = asUInt32(item.materialId)
    if (!materialId || !Array.isArray(item.bookings)) invalidResponse()
    return {
      materialId,
      name: asString(item.name),
      category: asString(item.category),
      totalStock: asUInt32(item.totalStock),
      bookedQuantity: asUInt32(item.bookedQuantity),
      availableQuantity: asUInt32(item.availableQuantity),
      isOverbooked: asBoolean(item.isOverbooked),
      isArchived: asBoolean(item.isArchived),
      bookings: item.bookings.map(bookingRaw => {
        const b = asObject(bookingRaw)
        const blockDate = asString(b.blockDate)
        const startMinutes = asUInt32(b.startMinutes)
        const endMinutes = asUInt32(b.endMinutes)
        if (!isIsoDate(blockDate) || startMinutes >= endMinutes || endMinutes > 1440) invalidResponse()
        return {
          blockId: asBigIntString(b.blockId),
          actionId: asBigIntString(b.actionId),
          blockTitle: asString(b.blockTitle),
          blockDate,
          startMinutes,
          endMinutes,
          quantity: asUInt32(b.quantity),
          sameAction: asBoolean(b.sameAction),
        }
      }),
    }
  })

  return { organizationId, actionId, startDate, endDate, materials }
}

function validateTimeRange(startMinutes: number, endMinutes: number): void {
  if (!Number.isInteger(startMinutes) || !Number.isInteger(endMinutes)
    || startMinutes < 0 || startMinutes >= 1440 || endMinutes <= 0 || endMinutes > 1440
    || startMinutes >= endMinutes) {
    invalidInput('Die Startzeit muss vor der Endzeit liegen (00:00 bis 24:00).')
  }
}

export function validatePlannerBlockWrite(
  payload: PlannerBlockWritePayload,
  options: { requireRevision?: boolean } = {},
): PlannerBlockWritePayload {
  if (options.requireRevision && (!Number.isInteger(payload.revision) || (payload.revision ?? 0) < 1 || (payload.revision ?? 0) > MAX_UINT32)) {
    invalidInput('Eine gültige Block-Version (Revision) ist erforderlich.')
  }
  if (!isIsoDate(payload.blockDate)) {
    invalidInput('Das Datum muss im Format JJJJ-MM-TT angegeben werden.')
  }
  validateTimeRange(payload.startMinutes, payload.endMinutes)

  const title = (payload.title ?? '').trim()
  if (!title || title.length > MAX_TITLE_LENGTH) {
    invalidInput(`Der Titel muss zwischen 1 und ${MAX_TITLE_LENGTH} Zeichen lang sein.`)
  }
  if (!BLOCK_TYPES.has(payload.blockType)) {
    invalidInput('Ungültiger Blocktyp. Erlaubt sind: Programm, Essen, Neutral.')
  }

  const workgroupId = payload.workgroupId ? assertUnsignedBigIntId(payload.workgroupId, 'Arbeitskreis-ID') : null

  const rawRecipeIds = payload.recipeIds !== undefined
    ? payload.recipeIds
    : (payload.recipeId ? [payload.recipeId] : [])
  if (rawRecipeIds.length > MAX_RECIPES_PER_BLOCK) {
    invalidInput(`Pro Planerblock können höchstens ${MAX_RECIPES_PER_BLOCK} Rezepte verknüpft werden.`)
  }
  const seenRecipes = new Set<string>()
  const recipeIds: string[] = []
  for (const id of rawRecipeIds) {
    const valid = assertUnsignedBigIntId(id, 'Rezept-ID')
    if (!seenRecipes.has(valid)) {
      seenRecipes.add(valid)
      recipeIds.push(valid)
    }
  }
  const recipeId = recipeIds[0] ?? null

  const notesHtml = payload.notesHtml == null ? null : payload.notesHtml
  if (notesHtml !== null && notesHtml.length > MAX_NOTES_LENGTH) {
    invalidInput(`Notizen dürfen höchstens ${MAX_NOTES_LENGTH} Zeichen enthalten.`)
  }

  const preferredCol = payload.preferredCol == null ? null : payload.preferredCol
  if (preferredCol !== null && (!Number.isInteger(preferredCol) || preferredCol < 0 || preferredCol > MAX_PREFERRED_COL)) {
    invalidInput(`Die Spaltenposition muss zwischen 0 und ${MAX_PREFERRED_COL} liegen.`)
  }

  if (payload.peopleUserIds.length > MAX_PEOPLE_PER_BLOCK) {
    invalidInput(`Pro Planerblock können höchstens ${MAX_PEOPLE_PER_BLOCK} Personen zugeordnet werden.`)
  }
  const seenPeople = new Set<string>()
  const peopleUserIds = payload.peopleUserIds.map(id => {
    const valid = assertUnsignedBigIntId(id, 'Benutzer-ID')
    if (seenPeople.has(valid)) invalidInput('Eine Person darf einem Planerblock nicht mehrfach zugeordnet werden.')
    seenPeople.add(valid)
    return valid
  })

  if (payload.materials.length > MAX_MATERIALS_PER_BLOCK) {
    invalidInput(`Pro Planerblock können höchstens ${MAX_MATERIALS_PER_BLOCK} Materialien gebucht werden.`)
  }
  const seenMaterials = new Set<number>()
  const materials = payload.materials.map(item => {
    if (!Number.isInteger(item.materialId) || item.materialId < 1 || item.materialId > MAX_UINT32) {
      invalidInput('Ungültige Material-ID in den Buchungen.')
    }
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > MAX_MATERIAL_QUANTITY) {
      invalidInput('Die gebuchte Materialmenge muss größer als 0 sein.')
    }
    if (seenMaterials.has(item.materialId)) {
      invalidInput('Ein Material darf pro Planerblock nur einmal gebucht werden.')
    }
    seenMaterials.add(item.materialId)
    return { materialId: item.materialId, quantity: item.quantity }
  })

  const rawCustom = payload.customMaterials ?? []
  if (rawCustom.length > MAX_CUSTOM_MATERIALS_PER_BLOCK) {
    invalidInput(`Pro Planerblock können höchstens ${MAX_CUSTOM_MATERIALS_PER_BLOCK} freie Materialien hinterlegt werden.`)
  }
  const customMaterials = rawCustom.map(item => {
    const name = (item.name ?? '').trim()
    if (!name || name.length > MAX_CUSTOM_MATERIAL_NAME_LENGTH) {
      invalidInput(`Der Name eines freien Materials muss zwischen 1 und ${MAX_CUSTOM_MATERIAL_NAME_LENGTH} Zeichen lang sein.`)
    }
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > MAX_MATERIAL_QUANTITY) {
      invalidInput('Die Menge eines freien Materials muss größer als 0 sein.')
    }
    return { name, quantity: item.quantity }
  })

  return {
    blockDate: payload.blockDate,
    startMinutes: payload.startMinutes,
    endMinutes: payload.endMinutes,
    title,
    blockType: payload.blockType,
    workgroupId,
    recipeId,
    recipeIds,
    noRecipe: payload.blockType === 'Essen' && recipeIds.length === 0 && payload.noRecipe === true,
    notesHtml: notesHtml?.trim() ? notesHtml : null,
    preferredCol,
    revision: payload.revision,
    peopleUserIds,
    materials,
    customMaterials,
  }
}

export function validatePlannerBlockMove(payload: PlannerBlockMovePayload): PlannerBlockMovePayload {
  if (!Number.isInteger(payload.revision) || payload.revision < 1 || payload.revision > MAX_UINT32) {
    invalidInput('Eine gültige Block-Version (Revision) ist erforderlich.')
  }
  if (!isIsoDate(payload.blockDate)) {
    invalidInput('Das Datum muss im Format JJJJ-MM-TT angegeben werden.')
  }
  validateTimeRange(payload.startMinutes, payload.endMinutes)
  const preferredCol = payload.preferredCol == null ? null : payload.preferredCol
  if (preferredCol !== null && (!Number.isInteger(preferredCol) || preferredCol < 0 || preferredCol > MAX_PREFERRED_COL)) {
    invalidInput(`Die Spaltenposition muss zwischen 0 und ${MAX_PREFERRED_COL} liegen.`)
  }
  return {
    blockDate: payload.blockDate,
    startMinutes: payload.startMinutes,
    endMinutes: payload.endMinutes,
    preferredCol,
    revision: payload.revision,
  }
}

function peakConcurrentWithinBookings(bookings: PlannerMaterialBookingConflict[]): number {
  const byDate = new Map<string, PlannerMaterialBookingConflict[]>()
  for (const booking of bookings) {
    const list = byDate.get(booking.blockDate) ?? []
    list.push(booking)
    byDate.set(booking.blockDate, list)
  }

  let maxPeak = 0
  for (const list of byDate.values()) {
    const events: Array<{ minute: number; kind: number; delta: number }> = []
    for (const b of list) {
      // Process end events (-1) before start events (+1) so back-to-back blocks do not double-count.
      events.push({ minute: b.startMinutes, kind: 1, delta: b.quantity })
      events.push({ minute: b.endMinutes, kind: -1, delta: b.quantity })
    }
    events.sort((a, b) => a.minute !== b.minute ? a.minute - b.minute : a.kind - b.kind)

    let running = 0
    for (const ev of events) {
      running += ev.kind > 0 ? ev.delta : -ev.delta
      if (running > maxPeak) maxPeak = running
    }
  }
  return maxPeak
}

// Mirrors ActionPlannerRepository.ComputePeakBookedQuantity exactly.
export function computePeakBookedQuantity(
  bookings: PlannerMaterialBookingConflict[],
  currentActionId: string,
): number {
  if (bookings.length === 0) return 0

  const byOtherAction = new Map<string, PlannerMaterialBookingConflict[]>()
  const sameAction: PlannerMaterialBookingConflict[] = []

  for (const booking of bookings) {
    if (booking.actionId === currentActionId) {
      sameAction.push(booking)
    } else {
      const list = byOtherAction.get(booking.actionId) ?? []
      list.push(booking)
      byOtherAction.set(booking.actionId, list)
    }
  }

  let total = peakConcurrentWithinBookings(sameAction)
  for (const group of byOtherAction.values()) {
    total += peakConcurrentWithinBookings(group)
  }
  return total
}

export function formatAvailabilityWarning(
  item: PlannerMaterialAvailability,
  requestedQuantity?: number,
): string | null {
  if (item.isArchived) {
    return `„${item.name}“ ist archiviert und kann nicht neu gebucht werden.`
  }

  const otherActionsCount = new Set(
    item.bookings.filter(b => !b.sameAction).map(b => b.actionId),
  ).size

  if (requestedQuantity != null && requestedQuantity > item.availableQuantity) {
    const context = otherActionsCount > 0
      ? ` (bereits durch ${otherActionsCount} andere ${otherActionsCount === 1 ? 'Aktion' : 'Aktionen'} bzw. parallele Blöcke belegt)`
      : ''
    return `Für „${item.name}“ sind nur ${item.availableQuantity} von ${item.totalStock} Stück frei (benötigt: ${requestedQuantity})${context}.`
  }

  if (item.isOverbooked) {
    return `„${item.name}“ ist überbucht: ${item.bookedQuantity} von ${item.totalStock} Stück im Aktionszeitraum belegt.`
  }

  if (item.availableQuantity === 0 && item.totalStock > 0) {
    return `„${item.name}“ ist im gesamten Aktionszeitraum vollständig belegt (${item.bookedQuantity}/${item.totalStock}).`
  }

  return null
}

export function plannerErrorMessage(error: unknown): string {
  if (error instanceof InvalidPlannerResponseError || error instanceof InvalidPlannerInputError) {
    return error.message
  }
  const failure = error as { statusCode?: number; status?: number; data?: { message?: string } } | null
  const serverMessage = typeof failure?.data?.message === 'string' ? failure.data.message : ''
  const code = failure?.statusCode ?? failure?.status
  if (code === 401) return 'Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.'
  if (code === 403) return serverMessage || 'Du hast keinen Zugriff auf den Aktionsplaner dieser Organisation.'
  if (code === 404) return serverMessage || 'Die Aktion oder der Planerblock wurde nicht gefunden.'
  if (code === 409) return serverMessage || 'Konflikt beim Speichern: Bitte lade den Planer erneut.'
  if (code === 400 && serverMessage) return serverMessage
  return serverMessage || 'Der Aktionsplaner konnte nicht geladen werden. Bitte versuche es erneut.'
}

// Race-safe read session capturing identity, organization, and action.
// Abort frees network resources; the generation + scope check is the consistency boundary.
export function createPlannerReadSession(
  getContext: () => PlannerScopeContext | null,
  request: (context: PlannerScopeContext, signal: AbortSignal) => Promise<unknown>,
  publish: (state: PlannerReadState) => void,
) {
  let generation = 0
  let controller: AbortController | undefined

  function invalidate() {
    generation++
    controller?.abort()
    controller = undefined
    publish(emptyPlannerReadState())
  }

  async function load() {
    invalidate()
    const context = getContext()
    if (!context) {
      publish({
        status: 'error',
        data: null,
        error: 'Keine aktive Organisation, Aktion oder Berechtigung für den Aktionsplaner.',
      })
      return
    }
    const { userId, organizationId, actionId } = context
    const ticket = generation
    const currentController = new AbortController()
    controller = currentController

    function isCurrent() {
      const next = getContext()
      return ticket === generation
        && !currentController.signal.aborted
        && next?.userId === userId
        && next.organizationId === organizationId
        && next.actionId === actionId
    }

    publish({ status: 'loading', data: null, error: '' })
    try {
      actionPlannerBasePath(organizationId, actionId)
      const payload = await request({ userId, organizationId, actionId }, currentController.signal)
      if (!isCurrent()) return
      const data = mapPlannerResponse(payload, organizationId, actionId)
      if (isCurrent()) publish({ status: 'ready', data, error: '' })
    } catch (error) {
      if (isCurrent()) publish({ status: 'error', data: null, error: plannerErrorMessage(error) })
    } finally {
      if (controller === currentController) controller = undefined
    }
  }

  return { load, invalidate }
}
