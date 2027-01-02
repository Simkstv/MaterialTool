import type { ActionColorKey, ActionIconKey } from '@/lib/actionAppearance'
import type { ActionItem, ActionScope } from '@/lib/actionsData'

export const MAX_ACTION_ATTACHMENT_BYTES = 5 * 1024 * 1024 // 5 MB
export const MAX_ACTION_STICKERS = 32

export const ACTION_API_SCOPES = [
  'Stamm',
  'Wös',
  'Jupfis',
  'Pfadis',
  'Rover',
  'Leiter',
  'Diözese',
  'Bundeslager/-aktion',
  'International',
] as const satisfies readonly ActionScope[]

export const ACTION_API_COLORS = [
  'indigo',
  'mint',
  'amber',
  'yellow',
  'blue',
  'rose',
  'cosmos',
  'ember',
  'holo',
] as const satisfies readonly ActionColorKey[]

export const ACTION_API_ICONS = [
  'tent',
  'trees',
  'flame',
  'compass',
  'backpack',
  'mountain',
  'utensils',
  'calendar-days',
  'sparkles',
  'map-pin',
  'ghost',
  'snowflake',
  'footprints',
  'waves',
  'flag',
  'dice-5',
  'church',
  'gift',
  'bike',
  'music',
  'trophy',
  'heart-handshake',
  'moon',
  'hammer',
] as const satisfies readonly ActionIconKey[]

export const ACTION_API_MODULES = ['planner', 'shopping', 'material'] as const
export type ActionModuleKey = (typeof ACTION_API_MODULES)[number]

export const WORKGROUP_API_ICONS = [
  'shield',
  'utensils',
  'compass',
  'package',
  'wrench',
  'camera',
  'music',
  'car',
  'heartPulse',
  'tent',
  'users',
  'megaphone',
] as const

export const WORKGROUP_API_KINDS = ['lead', 'custom', 'other'] as const
export type ActionWorkgroupKind = (typeof WORKGROUP_API_KINDS)[number]

export const ALLOWED_ATTACHMENT_CONTENT_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.oasis.opendocument.presentation',
] as const

export interface ActionStickerApiDto {
  id: string
  emoji: string
  x: number
  y: number
  rotate: number
  scale: number
  z: number
}

export interface ActionParticipantMemberApiDto {
  userId: string | null
  name: string
  role: string
}

export interface ActionSummaryApiDto {
  id: string
  organizationId: string
  title: string
  startDate: string
  endDate: string
  scope: ActionScope
  icon: ActionIconKey
  color: ActionColorKey
  stickers: ActionStickerApiDto[]
  locationName: string
  locationAddress: string
  locationLat: number | null
  locationLon: number | null
  participantsCount: number | null
  helpersCount: number | null
  participantsLabel: string
  hasContent: boolean
  /** Alle Aufgaben vor dem Beginn sind erledigt */
  isReady?: boolean
  isAssigned?: boolean
  /** false: nur die Karte ist sichtbar, hinein geht es mit dem Code der AK-Leitung */
  canAccess?: boolean
  modules: ActionModuleKey[]
  revision: number
  createdAt: string
  updatedAt: string
}

export interface ActionOrganizationMemberApiDto {
  id: string
  firstName: string
  lastName: string
  displayName: string
  email: string
  avatarKey: string | null
}

export interface ActionWorkgroupApiDto {
  id: string
  organizationId: string
  actionId: string
  name: string
  icon: string
  kind: ActionWorkgroupKind
  /** Automatische Aufgaben, die der AK übernimmt */
  responsibility: ActionWorkgroupResponsibility | null
  isProtected: boolean
  position: number
  revision: number
  memberIds: string[]
  createdAt: string
  updatedAt: string
}

export interface ActionTaskApiDto {
  id: string
  organizationId: string
  actionId: string
  title: string
  isDone: boolean
  dueDate: string | null
  assignedUserId: string | null
  assignedUserName: string | null
  position: number
  revision: number
  createdAt: string
  updatedAt: string
}

export interface ActionNoteApiDto {
  id: string
  organizationId: string
  actionId: string
  authorUserId: string | null
  authorName: string
  title: string
  body: string
  isPinned: boolean
  revision: number
  createdAt: string
  updatedAt: string
}

export type ActionAttachmentKind = 'file' | 'link'

export interface ActionAttachmentMetaApiDto {
  id: string
  organizationId: string
  actionId: string
  uploadedByUserId: string | null
  uploadedByName: string
  fileName: string
  contentType: string
  byteSize: number | null
  sha256Hex: string | null
  kind: ActionAttachmentKind
  externalUrl: string | null
  thumbnailUrl: string | null
  revision: number
  createdAt: string
}

export interface ActionAttachmentLinkCreatePayload {
  name: string
  url: string
  thumbnailUrl?: string | null
}

export interface ActionMaterialItemApiDto {
  id: string
  organizationId: string
  actionId: string
  materialId: number | null
  groupId: number | null
  name: string
  kind: 'material' | 'group'
  category: string
  isArchived: boolean
  quantity: number
  note: string
  position: number
  revision: number
  createdAt: string
  updatedAt: string
}

export interface ActionDetailApiDto extends ActionSummaryApiDto {
  participantMembers: ActionParticipantMemberApiDto[]
  workgroups: ActionWorkgroupApiDto[]
  tasks: ActionTaskApiDto[]
  notes: ActionNoteApiDto[]
  attachments: ActionAttachmentMetaApiDto[]
  materialItems: ActionMaterialItemApiDto[]
  organizationMembers: ActionOrganizationMemberApiDto[]
  canArchive: boolean
  /** AK-Leitung: darf AKs, Personen und Teilnehmendenliste verwalten; alle anderen erhalten nur einen Ausschnitt */
  canManagePeople: boolean
  createdByUserId: string | null
  /** Eigene Beitrittsanfrage ist noch offen; nur ohne Zugang */
  hasJoinRequest: boolean
  /** Wer beitreten möchte; nur für die AK-Leitung */
  joinRequestUserIds: string[]
}

export interface ActionWritePayload {
  title: string
  startDate: string
  endDate: string
  scope: ActionScope
  icon: ActionIconKey
  color: ActionColorKey
  stickers?: ActionStickerApiDto[]
  locationName?: string
  locationAddress?: string
  locationLat?: number | null
  locationLon?: number | null
  participantsCount?: number | null
  helpersCount?: number | null
  participantsLabel?: string
  participantMembers?: ActionParticipantMemberApiDto[]
  /** Fehlt die Auswahl, bleibt sie unverändert (beim Anlegen: alle) */
  modules?: ActionModuleKey[]
  /** Nur beim Anlegen; die AK-Leitung kommt immer dazu */
  workgroups?: ActionNewWorkgroup[]
  revision?: number
}

export type ActionWorkgroupResponsibility = 'kitchen' | 'program' | 'material'

export interface ActionNewWorkgroup {
  name: string
  icon: string
  responsibility?: ActionWorkgroupResponsibility
}

export interface ActionWorkgroupWritePayload {
  name: string
  icon: string
  kind?: ActionWorkgroupKind
  /** Fehlt das Feld, entscheidet das Backend anhand des Namens; `null` entfernt die Zuständigkeit. */
  responsibility?: ActionWorkgroupResponsibility | null
  memberIds?: string[]
  position?: number
  revision?: number
}

export interface ActionTaskWritePayload {
  title: string
  isDone?: boolean
  dueDate?: string | null
  assignedUserId?: string | null
  workgroupId?: string | null
  position?: number
  revision?: number
}

export interface ActionNoteWritePayload {
  title?: string
  body: string
  isPinned?: boolean
  revision?: number
}

export interface ActionAttachmentUploadPayload {
  fileName: string
  contentType: string
  contentBase64: string
}

export interface ActionMaterialItemWritePayload {
  materialId?: number | null
  groupId?: number | null
  quantity: number
  note?: string
  position?: number
  revision?: number
}

export interface ActionReadContext {
  userId: string
  organizationId: string
}

export interface ActionDetailReadContext extends ActionReadContext {
  actionId: string
}

export interface ActionListReadState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  items: ActionSummaryApiDto[]
  error: string
}

export interface ActionDetailReadState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  item: ActionDetailApiDto | null
  error: string
}

export const emptyActionListState = (): ActionListReadState => ({
  status: 'idle',
  items: [],
  error: '',
})

export const emptyActionDetailState = (): ActionDetailReadState => ({
  status: 'idle',
  item: null,
  error: '',
})

const MAX_UINT64 = 18446744073709551615n
const DECIMAL_BIGINT_REGEX = /^[1-9][0-9]{0,19}$/
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/

const scopeSet = new Set<string>(ACTION_API_SCOPES)
const colorSet = new Set<string>(ACTION_API_COLORS)
const iconSet = new Set<string>(ACTION_API_ICONS)
const moduleSet = new Set<string>(ACTION_API_MODULES)
const workgroupKindSet = new Set<string>(WORKGROUP_API_KINDS)
const workgroupResponsibilitySet = new Set<string>(['kitchen', 'program', 'material'])
const attachmentTypeSet = new Set<string>(ALLOWED_ATTACHMENT_CONTENT_TYPES)

export class InvalidActionResponseError extends Error {
  constructor(message = 'Die API hat ungültige oder nicht zu dieser Organisation gehörende Aktionsdaten geliefert.') {
    super(message)
    this.name = 'InvalidActionResponseError'
  }
}

function invalidResponse(message?: string): never {
  throw new InvalidActionResponseError(message)
}

export function isPositiveBigIntId(value: unknown): value is string {
  if (typeof value !== 'string' || !DECIMAL_BIGINT_REGEX.test(value)) return false
  try {
    const parsed = BigInt(value)
    return parsed >= 1n && parsed <= MAX_UINT64
  }
  catch {
    return false
  }
}

export function requireBigIntId(value: unknown, label = 'ID'): string {
  if (!isPositiveBigIntId(value)) {
    throw new Error(`Ungültige ${label}.`)
  }
  return value
}

export function actionsBasePath(organizationId: string): string {
  requireBigIntId(organizationId, 'Organisations-ID')
  return `/api/organizations/${organizationId}/actions`
}

export function actionDetailPath(organizationId: string, actionId: string): string {
  requireBigIntId(actionId, 'Aktions-ID')
  return `${actionsBasePath(organizationId)}/${actionId}`
}

export interface ActionJoinCodeApiDto {
  code: string | null
  createdAt: string | null
}

export function mapActionJoinCode(payload: unknown): ActionJoinCodeApiDto {
  const row = asObject(payload)
  return {
    code: row.code == null ? null : asString(row.code),
    createdAt: row.createdAt == null ? null : asString(row.createdAt),
  }
}

/** Zwei Viererblöcke lassen sich leichter vorlesen und abtippen */
export function formatActionJoinCode(code: string): string {
  return code.replace(/(.{4})(?=.)/g, '$1-')
}

export function actionAttachmentPath(organizationId: string, actionId: string, attachmentId: string): string {
  requireBigIntId(attachmentId, 'Anhang-ID')
  return `${actionDetailPath(organizationId, actionId)}/attachments/${attachmentId}`
}

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE_REGEX.test(value)) return false
  const parts = value.split('-').map(Number)
  const year = parts[0]
  const month = parts[1]
  const day = parts[2]
  if (!year || !month || !day || year < 1900 || year > 2199 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false
  }
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day
  )
}

/**
 * Generates valid ISO YYYY-MM-DD default dates for a preselected calendar month (0-based monthIndex).
 */
export function buildPreselectedMonthDates(
  year: number,
  monthIndex: number,
  durationDays = 1,
): { startDate: string, endDate: string } {
  const safeYear = Number.isInteger(year) && year >= 1900 && year <= 2199 ? year : new Date().getFullYear()
  const safeMonth = Number.isInteger(monthIndex) && monthIndex >= 0 && monthIndex <= 11 ? monthIndex : 0
  const safeDuration = Number.isInteger(durationDays) && durationDays >= 1 ? Math.min(durationDays, 365) : 1

  const start = new Date(Date.UTC(safeYear, safeMonth, 1))
  const end = new Date(Date.UTC(safeYear, safeMonth, safeDuration))

  const fmt = (date: Date) =>
    `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`

  return {
    startDate: fmt(start),
    endDate: fmt(end),
  }
}

function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalidResponse()
  return value as Record<string, unknown>
}

function asBigIntString(value: unknown): string {
  if (!isPositiveBigIntId(value)) invalidResponse()
  return value
}

function asUint(value: unknown, allowZero = true): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < (allowZero ? 0 : 1) || value > 4294967295) {
    invalidResponse()
  }
  return value
}

function asOptionalUint(value: unknown): number | null {
  return value == null ? null : asUint(value, true)
}

function asOptionalFiniteNumber(value: unknown): number | null {
  if (value == null) return null
  if (typeof value !== 'number' || !Number.isFinite(value)) invalidResponse()
  return value
}

function asString(value: unknown): string {
  if (typeof value !== 'string') invalidResponse()
  return value
}

function asOptionalString(value: unknown): string | null {
  return value == null ? null : asString(value)
}

function mapSticker(value: unknown): ActionStickerApiDto {
  const row = asObject(value)
  const x = asOptionalFiniteNumber(row.x)
  const y = asOptionalFiniteNumber(row.y)
  const rotate = asOptionalFiniteNumber(row.rotate)
  const scale = asOptionalFiniteNumber(row.scale)
  if (x === null || y === null || rotate === null || scale === null) invalidResponse()
  return {
    id: asString(row.id),
    emoji: asString(row.emoji),
    x,
    y,
    rotate,
    scale,
    z: asUint(row.z, true),
  }
}

function mapModules(value: unknown): ActionModuleKey[] {
  if (!Array.isArray(value) || value.some(key => !moduleSet.has(key))) invalidResponse()
  return [...value]
}

function mapParticipantMember(value: unknown): ActionParticipantMemberApiDto {
  const row = asObject(value)
  const userId = row.userId == null ? null : asBigIntString(row.userId)
  return {
    userId,
    name: asString(row.name),
    role: asString(row.role),
  }
}

export function mapActionSummary(payload: unknown, organizationId: string): ActionSummaryApiDto {
  requireBigIntId(organizationId, 'Organisations-ID')
  const row = asObject(payload)
  const rowOrgId = asBigIntString(row.organizationId)
  if (rowOrgId !== organizationId) {
    invalidResponse('Aktionsdaten gehören zu einer anderen Organisation.')
  }
  const id = asBigIntString(row.id)
  const startDate = asString(row.startDate)
  const endDate = asString(row.endDate)
  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate) || endDate < startDate) {
    invalidResponse()
  }
  const scope = asString(row.scope)
  const icon = asString(row.icon)
  const color = asString(row.color)
  if (!scopeSet.has(scope) || !iconSet.has(icon) || !colorSet.has(color)) {
    invalidResponse()
  }
  if (!Array.isArray(row.stickers) || typeof row.hasContent !== 'boolean') {
    invalidResponse()
  }
  return {
    id,
    organizationId: rowOrgId,
    title: asString(row.title),
    startDate,
    endDate,
    scope: scope as ActionScope,
    icon: icon as ActionIconKey,
    color: color as ActionColorKey,
    stickers: row.stickers.map(mapSticker),
    locationName: asString(row.locationName),
    locationAddress: asString(row.locationAddress),
    locationLat: asOptionalFiniteNumber(row.locationLat),
    locationLon: asOptionalFiniteNumber(row.locationLon),
    participantsCount: asOptionalUint(row.participantsCount),
    helpersCount: asOptionalUint(row.helpersCount),
    participantsLabel: asString(row.participantsLabel),
    hasContent: row.hasContent,
    isReady: row.isReady === true,
    isAssigned: typeof row.isAssigned === 'boolean' ? row.isAssigned : false,
    canAccess: row.canAccess !== false,
    modules: mapModules(row.modules),
    revision: asUint(row.revision, false),
    createdAt: asString(row.createdAt),
    updatedAt: asString(row.updatedAt),
  }
}

export function mapActionList(payload: unknown, organizationId: string): ActionSummaryApiDto[] {
  requireBigIntId(organizationId, 'Organisations-ID')
  if (!Array.isArray(payload)) invalidResponse()
  const seen = new Set<string>()
  return payload.map((item) => {
    const mapped = mapActionSummary(item, organizationId)
    if (seen.has(mapped.id)) invalidResponse()
    seen.add(mapped.id)
    return mapped
  })
}

export function mapActionWorkgroup(
  payload: unknown,
  organizationId: string,
  actionId: string,
): ActionWorkgroupApiDto {
  const row = asObject(payload)
  if (asBigIntString(row.organizationId) !== organizationId || asBigIntString(row.actionId) !== actionId) {
    invalidResponse('Arbeitskreis gehört zu einer anderen Organisation oder Aktion.')
  }
  const kind = asString(row.kind)
  if (!workgroupKindSet.has(kind) || typeof row.isProtected !== 'boolean' || !Array.isArray(row.memberIds)) {
    invalidResponse()
  }
  return {
    id: asBigIntString(row.id),
    organizationId,
    actionId,
    name: asString(row.name),
    icon: asString(row.icon),
    kind: kind as ActionWorkgroupKind,
    responsibility: workgroupResponsibilitySet.has(asString(row.responsibility ?? '')) ? row.responsibility as ActionWorkgroupResponsibility : null,
    isProtected: row.isProtected,
    position: asUint(row.position, true),
    revision: asUint(row.revision, false),
    memberIds: row.memberIds.map(asBigIntString),
    createdAt: asString(row.createdAt),
    updatedAt: asString(row.updatedAt),
  }
}

export function mapActionTask(
  payload: unknown,
  organizationId: string,
  actionId: string,
): ActionTaskApiDto {
  const row = asObject(payload)
  if (asBigIntString(row.organizationId) !== organizationId || asBigIntString(row.actionId) !== actionId) {
    invalidResponse('Aufgabe gehört zu einer anderen Organisation oder Aktion.')
  }
  if (typeof row.isDone !== 'boolean') invalidResponse()
  const dueDate = row.dueDate == null ? null : asString(row.dueDate)
  if (dueDate !== null && !isValidIsoDate(dueDate)) invalidResponse()
  return {
    id: asBigIntString(row.id),
    organizationId,
    actionId,
    title: asString(row.title),
    isDone: row.isDone,
    dueDate,
    assignedUserId: row.assignedUserId == null ? null : asBigIntString(row.assignedUserId),
    assignedUserName: asOptionalString(row.assignedUserName),
    position: asUint(row.position, true),
    revision: asUint(row.revision, false),
    createdAt: asString(row.createdAt),
    updatedAt: asString(row.updatedAt),
  }
}

export function mapActionNote(
  payload: unknown,
  organizationId: string,
  actionId: string,
): ActionNoteApiDto {
  const row = asObject(payload)
  if (asBigIntString(row.organizationId) !== organizationId || asBigIntString(row.actionId) !== actionId) {
    invalidResponse('Notiz gehört zu einer anderen Organisation oder Aktion.')
  }
  if (typeof row.isPinned !== 'boolean') invalidResponse()
  return {
    id: asBigIntString(row.id),
    organizationId,
    actionId,
    authorUserId: row.authorUserId == null ? null : asBigIntString(row.authorUserId),
    authorName: asString(row.authorName),
    title: asString(row.title),
    body: asString(row.body),
    isPinned: row.isPinned,
    revision: asUint(row.revision, false),
    createdAt: asString(row.createdAt),
    updatedAt: asString(row.updatedAt),
  }
}

export function mapActionAttachmentMeta(
  payload: unknown,
  organizationId: string,
  actionId: string,
): ActionAttachmentMetaApiDto {
  const row = asObject(payload)
  if (asBigIntString(row.organizationId) !== organizationId || asBigIntString(row.actionId) !== actionId) {
    invalidResponse('Anhang gehört zu einer anderen Organisation oder Aktion.')
  }
  const rawKind = row.kind == null ? 'file' : asString(row.kind)
  if (rawKind !== 'file' && rawKind !== 'link') {
    invalidResponse()
  }
  const kind: ActionAttachmentKind = rawKind
  const byteSize = kind === 'file' ? asUint(row.byteSize, false) : asOptionalUint(row.byteSize)
  const sha256Hex = asOptionalString(row.sha256Hex)
  const externalUrl = asOptionalString(row.externalUrl)
  const thumbnailUrl = asOptionalString(row.thumbnailUrl)
  if (kind === 'link' && !externalUrl) {
    invalidResponse()
  }
  return {
    id: asBigIntString(row.id),
    organizationId,
    actionId,
    uploadedByUserId: row.uploadedByUserId == null ? null : asBigIntString(row.uploadedByUserId),
    uploadedByName: asString(row.uploadedByName),
    fileName: asString(row.fileName),
    contentType: asString(row.contentType),
    byteSize,
    sha256Hex,
    kind,
    externalUrl,
    thumbnailUrl,
    revision: asUint(row.revision, false),
    createdAt: asString(row.createdAt),
  }
}

export function mapActionMaterialItem(
  payload: unknown,
  organizationId: string,
  actionId: string,
): ActionMaterialItemApiDto {
  const row = asObject(payload)
  if (asBigIntString(row.organizationId) !== organizationId || asBigIntString(row.actionId) !== actionId) {
    invalidResponse('Materiallisten-Eintrag gehört zu einer anderen Organisation oder Aktion.')
  }
  const kind = asString(row.kind)
  if (kind !== 'material' && kind !== 'group') invalidResponse()
  if (typeof row.isArchived !== 'boolean') invalidResponse()
  const materialId = asOptionalUint(row.materialId)
  const groupId = asOptionalUint(row.groupId)
  if ((materialId !== null) === (groupId !== null)) invalidResponse()
  return {
    id: asBigIntString(row.id),
    organizationId,
    actionId,
    materialId,
    groupId,
    name: asString(row.name),
    kind,
    category: asString(row.category),
    isArchived: row.isArchived,
    quantity: asUint(row.quantity, false),
    note: asString(row.note),
    position: asUint(row.position, true),
    revision: asUint(row.revision, false),
    createdAt: asString(row.createdAt),
    updatedAt: asString(row.updatedAt),
  }
}

function mapOrganizationMember(value: unknown): ActionOrganizationMemberApiDto {
  const row = asObject(value)
  return {
    id: asBigIntString(row.id),
    firstName: asString(row.firstName),
    lastName: asString(row.lastName),
    displayName: asString(row.displayName),
    email: asString(row.email),
    avatarKey: asOptionalString(row.avatarKey),
  }
}

export function mapActionDetail(
  payload: unknown,
  organizationId: string,
  expectedActionId?: string,
): ActionDetailApiDto {
  const summary = mapActionSummary(payload, organizationId)
  if (expectedActionId && summary.id !== expectedActionId) {
    invalidResponse('Die zurückgegebene Aktion stimmt nicht mit der angeforderten Aktions-ID überein.')
  }
  const row = asObject(payload)
  if (
    !Array.isArray(row.participantMembers)
    || !Array.isArray(row.workgroups)
    || !Array.isArray(row.tasks)
    || !Array.isArray(row.notes)
    || !Array.isArray(row.attachments)
    || !Array.isArray(row.materialItems)
    || !Array.isArray(row.organizationMembers)
  ) {
    invalidResponse()
  }
  return {
    ...summary,
    participantMembers: row.participantMembers.map(mapParticipantMember),
    workgroups: row.workgroups.map(item => mapActionWorkgroup(item, organizationId, summary.id)),
    tasks: row.tasks.map(item => mapActionTask(item, organizationId, summary.id)),
    notes: row.notes.map(item => mapActionNote(item, organizationId, summary.id)),
    attachments: row.attachments.map(item => mapActionAttachmentMeta(item, organizationId, summary.id)),
    materialItems: row.materialItems.map(item => mapActionMaterialItem(item, organizationId, summary.id)),
    organizationMembers: row.organizationMembers.map(mapOrganizationMember),
    canArchive: row.canArchive === true,
    canManagePeople: row.canManagePeople === true,
    createdByUserId: row.createdByUserId == null ? null : asBigIntString(row.createdByUserId),
    hasJoinRequest: row.hasJoinRequest === true,
    joinRequestUserIds: Array.isArray(row.joinRequestUserIds) ? row.joinRequestUserIds.map(asBigIntString) : [],
  }
}

export interface ActionPersonAccess {
  member: ActionOrganizationMemberApiDto
  isLead: boolean
  isCreator: boolean
  role: 'AK-Leitung' | 'Mitglied' | 'Teilnehmend' | 'Nicht zugeteilt'
}

/** Wer ohne Adminrechte in die Aktion kommt; die AK-Leitung steht oben */
export function listActionPeople(
  detail: Pick<ActionDetailApiDto, 'workgroups' | 'participantMembers' | 'organizationMembers' | 'createdByUserId'>,
): ActionPersonAccess[] {
  return detail.organizationMembers.flatMap((member) => {
    const kinds = detail.workgroups.filter(group => group.memberIds.includes(member.id)).map(group => group.kind)
    const isParticipant = detail.participantMembers.some(entry => entry.userId === member.id)
    const isCreator = detail.createdByUserId === member.id
    if (!kinds.length && !isParticipant && !isCreator) return []
    const isLead = kinds.includes('lead')
    const role = isLead
      ? 'AK-Leitung' as const
      : kinds.some(kind => kind !== 'other')
        ? 'Mitglied' as const
        : isParticipant ? 'Teilnehmend' as const : 'Nicht zugeteilt' as const
    return [{ member, isLead, isCreator, role }]
  }).sort((a, b) => Number(b.isLead) - Number(a.isLead))
}

export function formatParticipantsLabel(dto: Pick<ActionSummaryApiDto, 'participantsLabel' | 'participantsCount' | 'helpersCount'>): string {
  const trimmed = dto.participantsLabel.trim()
  if (trimmed) return trimmed
  if (dto.participantsCount !== null && dto.helpersCount !== null) {
    return `${dto.participantsCount} TN · ${dto.helpersCount} H`
  }
  if (dto.participantsCount !== null) return `${dto.participantsCount} TN`
  if (dto.helpersCount !== null) return `${dto.helpersCount} H`
  return 'TN offen'
}

export function normalizeActionStickersForApi(stickers: readonly ActionStickerApiDto[]): ActionStickerApiDto[] {
  return [...stickers]
    .sort((a, b) => a.z - b.z)
    .map((sticker, index) => ({
      id: sticker.id,
      emoji: sticker.emoji,
      x: Math.round(sticker.x * 100) / 100,
      y: Math.round(sticker.y * 100) / 100,
      rotate: Math.round(sticker.rotate * 100) / 100,
      scale: Math.round(sticker.scale * 1000) / 1000,
      z: index,
    }))
}

export function validateActionStickers(stickers: readonly ActionStickerApiDto[]): string | null {
  if (stickers.length > MAX_ACTION_STICKERS) {
    return `Maximal ${MAX_ACTION_STICKERS} Sticker pro Aktion sind erlaubt.`
  }
  const seen = new Set<string>()
  for (const sticker of stickers) {
    if (!sticker || typeof sticker !== 'object') return 'Ungültiger Sticker-Eintrag.'
    const id = typeof sticker.id === 'string' ? sticker.id.trim() : ''
    if (!id || id.length > 64 || /[\r\n]/.test(id)) return 'Ungültige Sticker-ID.'
    if (seen.has(id)) return 'Doppelte Sticker-ID.'
    seen.add(id)
    const emoji = typeof sticker.emoji === 'string' ? sticker.emoji.trim() : ''
    if (!emoji || emoji.length > 64 || /[\r\n]/.test(emoji)) return 'Ungültiges Sticker-Motiv.'
    if (
      !Number.isFinite(sticker.x) || sticker.x < -20 || sticker.x > 120
      || !Number.isFinite(sticker.y) || sticker.y < -20 || sticker.y > 120
      || !Number.isFinite(sticker.rotate) || sticker.rotate < -360 || sticker.rotate > 360
      || !Number.isFinite(sticker.scale) || sticker.scale < 0.2 || sticker.scale > 4
      || !Number.isInteger(sticker.z) || sticker.z < 0 || sticker.z > 10_000
    ) {
      return 'Ungültige Sticker-Position oder Skalierung.'
    }
  }
  return null
}

export function buildActionStickersUpdatePayload(
  detail: ActionDetailApiDto,
  stickers: readonly ActionStickerApiDto[],
  appearance?: { icon?: ActionIconKey, color?: ActionColorKey },
): ActionWritePayload {
  return {
    title: detail.title,
    startDate: detail.startDate,
    endDate: detail.endDate,
    scope: detail.scope,
    icon: appearance?.icon ?? detail.icon,
    color: appearance?.color ?? detail.color,
    stickers: normalizeActionStickersForApi(stickers),
    locationName: detail.locationName,
    locationAddress: detail.locationAddress,
    locationLat: detail.locationLat,
    locationLon: detail.locationLon,
    participantsCount: detail.participantsCount,
    helpersCount: detail.helpersCount,
    participantsLabel: detail.participantsLabel,
    participantMembers: detail.participantMembers,
    revision: detail.revision,
  }
}

export function toActionSummary(detail: ActionDetailApiDto): ActionSummaryApiDto {
  return {
    id: detail.id,
    organizationId: detail.organizationId,
    title: detail.title,
    startDate: detail.startDate,
    endDate: detail.endDate,
    scope: detail.scope,
    icon: detail.icon,
    color: detail.color,
    stickers: detail.stickers,
    locationName: detail.locationName,
    locationAddress: detail.locationAddress,
    locationLat: detail.locationLat,
    locationLon: detail.locationLon,
    participantsCount: detail.participantsCount,
    helpersCount: detail.helpersCount,
    participantsLabel: detail.participantsLabel,
    hasContent: detail.hasContent,
    isReady: detail.isReady,
    isAssigned: detail.isAssigned,
    canAccess: detail.canAccess,
    modules: detail.modules,
    revision: detail.revision,
    createdAt: detail.createdAt,
    updatedAt: detail.updatedAt,
  }
}

export function toActionItem(dto: ActionSummaryApiDto): ActionItem {
  return {
    id: dto.id,
    title: dto.title,
    startDate: dto.startDate,
    endDate: dto.endDate,
    location: dto.locationName || dto.locationAddress || 'Ort offen',
    scope: dto.scope,
    participantsLabel: formatParticipantsLabel(dto),
    icon: dto.icon,
    color: dto.color,
    stickers: dto.stickers,
    hasContent: dto.hasContent,
    isReady: dto.isReady ?? false,
    isAssigned: dto.isAssigned ?? false,
    canAccess: dto.canAccess ?? true,
  }
}

export function validateActionWritePayload(payload: ActionWritePayload, updating = false): string | null {
  const title = payload.title.trim()
  if (!title || title.length > 150) return 'Bitte gib einen Aktionsnamen (1–150 Zeichen) ein.'
  if (!isValidIsoDate(payload.startDate)) return 'Bitte gib ein gültiges Startdatum (YYYY-MM-DD) ein.'
  if (!isValidIsoDate(payload.endDate)) return 'Bitte gib ein gültiges Enddatum (YYYY-MM-DD) ein.'
  if (payload.endDate < payload.startDate) return 'Das Enddatum darf nicht vor dem Startdatum liegen.'
  if (!scopeSet.has(payload.scope)) return 'Bitte wähle eine gültige Ebene/Stufe.'
  if (!iconSet.has(payload.icon)) return 'Bitte wähle ein gültiges Aktions-Icon.'
  if (!colorSet.has(payload.color)) return 'Bitte wähle eine gültige Aktionsfarbe.'
  if (payload.locationName && payload.locationName.trim().length > 200) {
    return 'Der Ortsname darf maximal 200 Zeichen lang sein.'
  }
  if (payload.locationAddress && payload.locationAddress.trim().length > 300) {
    return 'Die Adresse darf maximal 300 Zeichen lang sein.'
  }
  if (payload.participantsCount != null && (!Number.isInteger(payload.participantsCount) || payload.participantsCount < 0 || payload.participantsCount > 100_000)) {
    return 'Bitte gib eine gültige Teilnehmendenzahl (0–100.000) ein.'
  }
  if (payload.helpersCount != null && (!Number.isInteger(payload.helpersCount) || payload.helpersCount < 0 || payload.helpersCount > 100_000)) {
    return 'Bitte gib eine gültige Helfendenzahl (0–100.000) ein.'
  }
  if (payload.stickers !== undefined) {
    const stickerError = validateActionStickers(payload.stickers)
    if (stickerError) return stickerError
  }
  if (updating && (!payload.revision || !Number.isInteger(payload.revision) || payload.revision < 1)) {
    return 'Versionsnummer fehlt. Bitte lade die Aktion erneut.'
  }
  return null
}

const EXTENSION_TO_CONTENT_TYPE: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}

export function inferAttachmentContentType(file: { name: string, type: string }): string {
  const normalizedType = file.type.trim().toLowerCase()
  if (normalizedType && normalizedType !== 'application/octet-stream') {
    return normalizedType
  }
  const dotIndex = file.name.lastIndexOf('.')
  const ext = dotIndex >= 0 ? file.name.slice(dotIndex + 1).toLowerCase() : ''
  return EXTENSION_TO_CONTENT_TYPE[ext] ?? normalizedType
}

export function validateActionAttachmentFile(file: { name: string, type: string, size: number }): string | null {
  if (!file.name.trim()) return 'Der Dateiname fehlt.'
  if (file.size <= 0) return 'Leere Dateien können nicht hochgeladen werden.'
  if (file.size > MAX_ACTION_ATTACHMENT_BYTES) return 'Der Anhang darf maximal 5 MB groß sein.'
  const normalizedType = inferAttachmentContentType(file)
  if (!attachmentTypeSet.has(normalizedType)) {
    return 'Dieser Dateityp ist aus Sicherheitsgründen nicht erlaubt.'
  }
  return null
}

const ACCESS_ERROR_CODES = new Set([
  'ACTION_ACCESS_REQUIRED', 'INVALID_JOIN_CODE', 'TOO_MANY_ATTEMPTS', 'ACTION_LEAD_REQUIRED', 'ACTION_LEAD_REQUIRES_MEMBER',
  'ACTION_ALREADY_JOINED', 'ACTION_JOIN_REQUEST_NOT_FOUND', 'TEMPORARY_ACCESS_CANNOT_JOIN',
])

export function formatActionApiError(
  error: unknown,
  fallback = 'Die Aktionsdaten konnten nicht verarbeitet werden. Bitte versuche es erneut.',
): string {
  if (error instanceof InvalidActionResponseError) return error.message
  const failure = error as {
    statusCode?: number
    status?: number
    data?: { message?: string, error?: string, detail?: string, errorCode?: string }
  } | null
  const code = failure?.statusCode ?? failure?.status
  if (failure?.data?.detail && ACCESS_ERROR_CODES.has(failure.data.errorCode ?? '')) return failure.data.detail
  const serverMessage = typeof failure?.data?.message === 'string' ? failure.data.message.trim() : ''
  if (serverMessage) return serverMessage
  if (code === 401) return 'Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.'
  if (code === 403) return 'Du hast keinen Zugriff auf die Aktionen dieser Organisation.'
  if (code === 404) return 'Die angeforderte Aktion wurde nicht gefunden.'
  if (code === 409) return 'Die Daten wurden zwischenzeitlich geändert. Bitte lade die Ansicht erneut.'
  if (code === 413) return 'Die Datei ist zu groß (maximal 5 MB).'
  return fallback
}

// Race-safe read sessions: AbortController optimizes network traffic, while
// ticket + captured context strictly guard state publication.
export function createActionListReadSession(
  getContext: () => ActionReadContext | null,
  request: (organizationId: string, signal: AbortSignal) => Promise<unknown>,
  publish: (state: ActionListReadState) => void,
) {
  let generation = 0
  let controller: AbortController | undefined

  function invalidate() {
    generation++
    controller?.abort()
    controller = undefined
    publish(emptyActionListState())
  }

  async function load() {
    invalidate()
    const context = getContext()
    if (!context) {
      publish({
        status: 'error',
        items: [],
        error: 'Keine aktive Organisation oder das Modul Aktionen ist deaktiviert.',
      })
      return
    }
    const { userId, organizationId } = context
    const ticket = generation
    const currentController = new AbortController()
    controller = currentController
    const isCurrent = () => {
      const next = getContext()
      return ticket === generation
        && !currentController.signal.aborted
        && next?.userId === userId
        && next?.organizationId === organizationId
    }

    publish({ status: 'loading', items: [], error: '' })
    try {
      actionsBasePath(organizationId)
      const payload = await request(organizationId, currentController.signal)
      if (!isCurrent()) return
      const items = mapActionList(payload, organizationId)
      if (isCurrent()) publish({ status: 'ready', items, error: '' })
    }
    catch (error) {
      if (isCurrent()) {
        publish({
          status: 'error',
          items: [],
          error: formatActionApiError(error, 'Die Aktionsliste konnte nicht geladen werden.'),
        })
      }
    }
    finally {
      if (controller === currentController) controller = undefined
    }
  }

  return { load, invalidate }
}

export function createActionDetailReadSession(
  getContext: () => ActionDetailReadContext | null,
  request: (organizationId: string, actionId: string, signal: AbortSignal) => Promise<unknown>,
  publish: (state: ActionDetailReadState) => void,
) {
  let generation = 0
  let controller: AbortController | undefined

  function invalidate() {
    generation++
    controller?.abort()
    controller = undefined
    publish(emptyActionDetailState())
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
    if (!context) {
      if (!silent) {
        publish({
          status: 'error',
          item: null,
          error: 'Keine gültige Aktion oder keine aktive Organisation ausgewählt.',
        })
      }
      return
    }
    const { userId, organizationId, actionId } = context
    const ticket = generation
    const currentController = new AbortController()
    controller = currentController
    const isCurrent = () => {
      const next = getContext()
      return ticket === generation
        && !currentController.signal.aborted
        && next?.userId === userId
        && next?.organizationId === organizationId
        && next?.actionId === actionId
    }

    if (!silent) publish({ status: 'loading', item: null, error: '' })
    try {
      actionDetailPath(organizationId, actionId)
      const payload = await request(organizationId, actionId, currentController.signal)
      if (!isCurrent()) return
      const item = mapActionDetail(payload, organizationId, actionId)
      if (isCurrent()) publish({ status: 'ready', item, error: '' })
    }
    catch (error) {
      if (isCurrent()) {
        const status = (error as { statusCode?: number, status?: number } | null)?.statusCode
          ?? (error as { status?: number } | null)?.status
        if (!silent || status === 403 || status === 404) {
          publish({
            status: 'error',
            item: null,
            error: formatActionApiError(error, 'Die Aktion konnte nicht geladen werden.'),
          })
        }
      }
    }
    finally {
      if (controller === currentController) controller = undefined
    }
  }

  return { load, invalidate }
}
