import type { MaterialCategory, MaterialStatus } from '@/components/material/materialConfig'

export type ReturnStatusOption = Extract<
  MaterialStatus,
  'Im Lager' | 'Beschädigt' | 'Defekt' | 'Überprüfen' | 'Verbraucht' | 'Leer'
>

export type ReturnIssueTag =
  | 'riss_bruch'
  | 'teil_fehlt'
  | 'funktion_defekt'
  | 'verschmutzt'
  | 'leer'

export type RepairStatus = 'open' | 'in_repair' | 'resolved'

export type DamagePhotoMimeType = 'image/jpeg' | 'image/png' | 'image/webp'

export const ALLOWED_RETURN_STATUSES: readonly ReturnStatusOption[] = [
  'Im Lager',
  'Beschädigt',
  'Defekt',
  'Überprüfen',
  'Verbraucht',
  'Leer',
]

export const ALLOWED_MATERIAL_STATUSES: readonly MaterialStatus[] = [
  'Im Lager',
  'Außer Haus',
  'In Reparatur',
  'Überprüfen',
  'Beschädigt',
  'Defekt',
  'Verbraucht',
  'Leer',
]

export const ALLOWED_CATEGORIES: readonly MaterialCategory[] = [
  'zelt',
  'kueche',
  'tools',
  'hygiene',
  'sonstiges',
]

export const ALLOWED_REPAIR_STATUSES: readonly RepairStatus[] = [
  'open',
  'in_repair',
  'resolved',
]

export const ALLOWED_ISSUE_TAGS: readonly ReturnIssueTag[] = [
  'riss_bruch',
  'teil_fehlt',
  'funktion_defekt',
  'verschmutzt',
  'leer',
]

export const ALLOWED_PHOTO_MIME_TYPES: readonly DamagePhotoMimeType[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
]

export const MAX_QR_CODE_LENGTH = 100
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024 // 5 MiB
export const MAX_PHOTO_COUNT = 5

const MAX_UINT64 = 18446744073709551615n
const MAX_UINT32 = 4294967295

export const REPAIR_STATUS_LABELS: Record<RepairStatus, string> = {
  open: 'Offen',
  in_repair: 'In Reparatur',
  resolved: 'Behoben',
}

/** `total` und `returned` fehlen ohne Zugang zur Aktion */
export interface LiveScannerAction {
  id: string
  title: string
  icon: string
  color: string
  total: number | null
  returned: number | null
}

export interface LiveScannerOpenItem {
  materialId: number
  name: string
  category: MaterialCategory
  location: string
}

export interface LiveKnownDamage {
  id: string
  materialStatus: MaterialStatus
  issueTags: ReturnIssueTag[]
  description: string
}

export interface LiveScannerMaterial {
  /** Aktionen, für die das Material noch zurück muss; nur beim Nachschlagen gefüllt */
  actions: LiveScannerAction[]
  knownDamages: LiveKnownDamage[]
  id: number
  organizationId: string
  parentId: number | null
  name: string
  category: MaterialCategory
  location: string
  quantity: number
  targetQuantity: number | null
  status: MaterialStatus
  inventoryNumber: string | null
  qrCode: string | null
  revision: number
  isContainer: boolean
  children: LiveScannerMaterial[]
}

export interface LiveDamagePhoto {
  id: string
  damageReportId: string
  fileName: string
  contentType: DamagePhotoMimeType
  sizeBytes: number
  createdAt: string
}

export interface LiveMaterialReturn {
  id: string
  organizationId: string
  materialId: number
  materialName: string
  inventoryNumber: string | null
  qrCode: string | null
  actionId: string | null
  previousStatus: MaterialStatus
  previousQuantity: number
  status: ReturnStatusOption
  returnedQuantity: number | null
  issueTags: ReturnIssueTag[]
  note: string
  missingChildNames: string[]
  damageReportId: string | null
  photoIds: string[]
  returnedByUserId: string | null
  returnedByName: string
  returnedAt: string
  revision: number
  correctedByReturnId: string | null
  correctionReason: string | null
  correctedAt: string | null
}

export interface LiveMaterialReturnPage {
  organizationId: string
  items: LiveMaterialReturn[]
  nextBeforeId: string | null
}

export interface LiveDamageReport {
  id: string
  organizationId: string
  materialId: number
  materialName: string
  inventoryNumber: string | null
  materialLocation: string
  materialCategory: MaterialCategory
  materialQuantity: number
  materialTargetQuantity: number | null
  materialCurrentStatus: MaterialStatus
  materialRevision: number
  returnId: string | null
  actionId: string | null
  reportedByUserId: string | null
  reportedByName: string
  assignedToUserId: string | null
  assignedToName: string | null
  title: string
  description: string
  materialStatus: MaterialStatus
  issueTags: ReturnIssueTag[]
  repairStatus: RepairStatus
  resolutionNote: string | null
  resolvedByUserId: string | null
  resolvedByName: string | null
  resolvedAt: string | null
  revision: number
  createdAt: string
  updatedAt: string
  photos: LiveDamagePhoto[]
}

export interface LiveDamageReportPage {
  organizationId: string
  items: LiveDamageReport[]
  nextBeforeId: string | null
}

export interface LiveCreateReturnResponse {
  returnEntry: LiveMaterialReturn
  material: LiveScannerMaterial
  damageReport: LiveDamageReport | null
  /** Stand der Aktion nach der Rückgabe */
  action: LiveScannerAction | null
}

export interface LiveUndoReturnResponse {
  material: LiveScannerMaterial
  /** Stand der Aktion, nachdem die Rückgabe zurückgenommen wurde */
  action: LiveScannerAction | null
  archivedDamageReportId: string | null
}

export interface DamagePhotoUploadPayload {
  fileName: string
  contentType: DamagePhotoMimeType
  base64Data: string
}

export interface CreateLiveReturnPayload {
  materialId: number
  materialRevision: number
  actionId?: string | null
  status: ReturnStatusOption
  returnedQuantity?: number | null
  issueTags: ReturnIssueTag[]
  note: string
  missingChildIds?: number[]
  photo?: DamagePhotoUploadPayload | null
  damageTitle?: string | null
}

export interface CorrectLiveReturnPayload {
  expectedRevision: number
  reason: string
  status: ReturnStatusOption
  returnedQuantity?: number | null
  issueTags: ReturnIssueTag[]
  note: string
}

export interface UpdateDamageStatusPayload {
  revision: number
  repairStatus: RepairStatus
  resolutionNote?: string | null
  updateMaterialStatus?: boolean
  materialStatus?: MaterialStatus
}

export interface ScopedReadContext {
  userId: string
  organizationId: string
}

export interface ScopedReadState<T> {
  status: 'idle' | 'loading' | 'ready' | 'error'
  data: T | null
  error: string
}

export function isBigIntId(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{0,19}$/.test(value) && BigInt(value) <= MAX_UINT64
}

export function assertBigIntId(value: string, label = 'ID'): string {
  if (!isBigIntId(value)) {
    throw new Error(`Ungültige ${label}.`)
  }
  return value
}

export function assertOrgId(organizationId: string): string {
  return assertBigIntId(organizationId, 'Organisations-ID')
}

export function scannerBasePath(organizationId: string): string {
  return `/api/organizations/${assertOrgId(organizationId)}/scanner`
}

export function damagesBasePath(organizationId: string): string {
  return `/api/organizations/${assertOrgId(organizationId)}/damages`
}

export function damagePhotoUrl(organizationId: string, photoId: string): string {
  return `${damagesBasePath(organizationId)}/photos/${assertBigIntId(photoId, 'Foto-ID')}`
}

export function extractCodeFromQrPayload(rawPayload: string): string {
  const trimmed = rawPayload.trim()
  if (!trimmed) return ''

  try {
    const parsedUrl = new URL(trimmed)
    if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
      const codeParam = parsedUrl.searchParams.get('code')
      if (codeParam?.trim()) {
        return codeParam.trim()
      }
      const lastSegment = parsedUrl.pathname.split('/').filter(Boolean).pop()
      if (lastSegment && lastSegment.toLowerCase() !== 'scanner') {
        return decodeURIComponent(lastSegment)
      }
    }
  }
  catch {
    // Plain text code
  }

  return trimmed
}

export function normalizeQrCode(rawPayload: string): string {
  const extracted = extractCodeFromQrPayload(rawPayload)
  const normalized = extracted.trim().toUpperCase()
  if (!normalized || normalized.length > MAX_QR_CODE_LENGTH || /[\u0000-\u001f\u007f-\u009f]/.test(normalized)) {
    return ''
  }
  return normalized
}

export function validateDamagePhotoMeta(file: { name: string; type: string; size: number }): { valid: boolean; error?: string } {
  const mime = file.type.trim().toLowerCase()
  if (!ALLOWED_PHOTO_MIME_TYPES.includes(mime as DamagePhotoMimeType)) {
    return { valid: false, error: 'Nur JPEG-, PNG- und WebP-Fotos sind erlaubt.' }
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { valid: false, error: 'Das ausgewählte Foto ist leer.' }
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return { valid: false, error: 'Das Foto darf maximal 5 MB groß sein.' }
  }
  return { valid: true }
}

export interface DamageTransitionPermissions {
  canEdit: boolean
  canEditOwn: boolean
  canResolve: boolean
  canReopen: boolean
  isOwner: boolean
}

export function canTransitionRepairStatus(
  from: RepairStatus,
  to: RepairStatus,
  permissions: DamageTransitionPermissions,
): boolean {
  if (from === to) return false
  if (to === 'resolved') return permissions.canResolve
  if (from === 'resolved') return permissions.canReopen
  return permissions.canEdit || permissions.canResolve || (permissions.isOwner && permissions.canEditOwn)
}

/** Muss zur Prüfung in UpdateDamageStatusAsync (Backend) passen. */
export function canUpdateDamageMaterialStatus(
  nextRepairStatus: RepairStatus,
  nextMaterialStatus: string | undefined,
  canEditMaterial: boolean,
): boolean {
  if (canEditMaterial) return true
  return nextRepairStatus === 'resolved' && (nextMaterialStatus ?? 'Im Lager') === 'Im Lager'
}

function asObject(value: unknown, message: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(message)
  return value as Record<string, unknown>
}

function asUint32(value: unknown, message: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_UINT32) throw new Error(message)
  return value
}

function asPositiveUint32(value: unknown, message: string): number {
  const n = asUint32(value, message)
  if (n === 0) throw new Error(message)
  return n
}

function asString(value: unknown, message: string): string {
  if (typeof value !== 'string') throw new Error(message)
  return value
}

function asNullableString(value: unknown, message: string): string | null {
  if (value === null || value === undefined) return null
  return asString(value, message)
}

function asNullableBigIntId(value: unknown, message: string): string | null {
  if (value === null || value === undefined) return null
  if (!isBigIntId(value)) throw new Error(message)
  return value
}

function asIssueTags(value: unknown, message: string): ReturnIssueTag[] {
  if (!Array.isArray(value)) throw new Error(message)
  return value.map((tag) => {
    if (typeof tag !== 'string' || !ALLOWED_ISSUE_TAGS.includes(tag as ReturnIssueTag)) throw new Error(message)
    return tag as ReturnIssueTag
  })
}

export function mapScannerAction(payload: unknown): LiveScannerAction {
  const msg = 'Die Aktionsdaten sind ungültig.'
  const obj = asObject(payload, msg)
  if (!isBigIntId(obj.id)) throw new Error(msg)
  const total = obj.total === null || obj.total === undefined ? null : asUint32(obj.total, msg)
  const returned = obj.returned === null || obj.returned === undefined ? null : asUint32(obj.returned, msg)
  if ((total === null) !== (returned === null) || (returned ?? 0) > (total ?? 0)) throw new Error(msg)
  return {
    id: obj.id,
    title: asString(obj.title, msg),
    icon: asString(obj.icon, msg),
    color: asString(obj.color, msg),
    total,
    returned,
  }
}

export function mapScannerActionList(payload: unknown, organizationId: string): LiveScannerAction[] {
  assertOrgId(organizationId)
  const msg = 'Die Aktionen sind ungültig oder gehören zu einer anderen Organisation.'
  const obj = asObject(payload, msg)
  if (obj.organizationId !== organizationId || !Array.isArray(obj.items)) throw new Error(msg)
  return obj.items.map(mapScannerAction)
}

export function mapScannerOpenItems(payload: unknown, organizationId: string, actionId: string): LiveScannerOpenItem[] {
  assertOrgId(organizationId)
  const msg = 'Das offene Material ist ungültig oder gehört zu einer anderen Aktion.'
  const obj = asObject(payload, msg)
  if (obj.organizationId !== organizationId || obj.actionId !== actionId || !Array.isArray(obj.items)) throw new Error(msg)
  return obj.items.map((raw) => {
    const item = asObject(raw, msg)
    const category = asString(item.category, msg)
    if (!ALLOWED_CATEGORIES.includes(category as MaterialCategory)) throw new Error(msg)
    return {
      materialId: asPositiveUint32(item.materialId, msg),
      name: asString(item.name, msg),
      category: category as MaterialCategory,
      location: asString(item.location, msg),
    }
  })
}

function mapKnownDamage(payload: unknown): LiveKnownDamage {
  const msg = 'Die bekannten Mängel sind ungültig.'
  const obj = asObject(payload, msg)
  const status = asString(obj.materialStatus, msg)
  if (!isBigIntId(obj.id) || !ALLOWED_MATERIAL_STATUSES.includes(status as MaterialStatus)) throw new Error(msg)
  return {
    id: obj.id,
    materialStatus: status as MaterialStatus,
    issueTags: asIssueTags(obj.issueTags, msg),
    description: asString(obj.description, msg),
  }
}

/** „3 offen“ oder „Alles zurück“; leer, wenn der Stand nicht sichtbar ist */
export function openItemsText(action: Pick<LiveScannerAction, 'total' | 'returned'>): string {
  if (action.total === null || action.returned === null) return ''
  const open = action.total - action.returned
  return open > 0 ? `${open} offen` : 'Alles zurück'
}

/** Zweite Zeile der Bestätigung nach einer Rückgabe */
export function returnProgressText(action: LiveScannerAction | null): string | undefined {
  if (!action || action.total === null || action.returned === null) return undefined
  const open = action.total - action.returned
  return open > 0 ? `Noch ${open} offen` : `${action.title} ist komplett`
}

export function mapScannerMaterial(payload: unknown, organizationId: string): LiveScannerMaterial {
  assertOrgId(organizationId)
  const msg = 'Die Materialantwort ist ungültig oder gehört zu einer anderen Organisation.'
  const obj = asObject(payload, msg)
  if (obj.organizationId !== organizationId) throw new Error(msg)
  const id = asPositiveUint32(obj.id, msg)
  const parentId = obj.parentId === null || obj.parentId === undefined ? null : asPositiveUint32(obj.parentId, msg)
  const category = asString(obj.category, msg)
  const status = asString(obj.status, msg)
  if (!ALLOWED_CATEGORIES.includes(category as MaterialCategory) || !ALLOWED_MATERIAL_STATUSES.includes(status as MaterialStatus)) {
    throw new Error(msg)
  }
  if (typeof obj.isContainer !== 'boolean' || !Array.isArray(obj.children)) throw new Error(msg)
  const seenChildIds = new Set<number>()
  const children = obj.children.map((child) => {
    const mapped = mapScannerMaterial(child, organizationId)
    if (mapped.parentId !== id || seenChildIds.has(mapped.id)) throw new Error(msg)
    seenChildIds.add(mapped.id)
    return mapped
  })
  return {
    id,
    organizationId,
    parentId,
    name: asString(obj.name, msg),
    category: category as MaterialCategory,
    location: asString(obj.location, msg),
    quantity: asUint32(obj.quantity, msg),
    targetQuantity: obj.targetQuantity === null || obj.targetQuantity === undefined ? null : asUint32(obj.targetQuantity, msg),
    status: status as MaterialStatus,
    inventoryNumber: asNullableString(obj.inventoryNumber, msg),
    qrCode: asNullableString(obj.qrCode, msg),
    revision: asPositiveUint32(obj.revision, msg),
    isContainer: obj.isContainer,
    children,
    actions: Array.isArray(obj.actions) ? obj.actions.map(mapScannerAction) : [],
    knownDamages: Array.isArray(obj.knownDamages) ? obj.knownDamages.map(mapKnownDamage) : [],
  }
}

export function mapDamagePhoto(payload: unknown, damageReportId: string): LiveDamagePhoto {
  assertBigIntId(damageReportId, 'Schadens-ID')
  const msg = 'Die Fotodaten sind ungültig.'
  const obj = asObject(payload, msg)
  if (!isBigIntId(obj.id) || obj.damageReportId !== damageReportId) throw new Error(msg)
  const contentType = asString(obj.contentType, msg)
  if (!ALLOWED_PHOTO_MIME_TYPES.includes(contentType as DamagePhotoMimeType)) throw new Error(msg)
  const sizeBytes = asPositiveUint32(obj.sizeBytes, msg)
  if (sizeBytes > MAX_PHOTO_BYTES) throw new Error(msg)
  return {
    id: obj.id,
    damageReportId,
    fileName: asString(obj.fileName, msg),
    contentType: contentType as DamagePhotoMimeType,
    sizeBytes,
    createdAt: asString(obj.createdAt, msg),
  }
}

export function mapMaterialReturn(payload: unknown, organizationId: string): LiveMaterialReturn {
  assertOrgId(organizationId)
  const msg = 'Der Rückgabeeintrag ist ungültig oder gehört zu einer anderen Organisation.'
  const obj = asObject(payload, msg)
  if (!isBigIntId(obj.id) || obj.organizationId !== organizationId) throw new Error(msg)
  const previousStatus = asString(obj.previousStatus, msg)
  const status = asString(obj.status, msg)
  if (!ALLOWED_MATERIAL_STATUSES.includes(previousStatus as MaterialStatus) || !ALLOWED_RETURN_STATUSES.includes(status as ReturnStatusOption)) {
    throw new Error(msg)
  }
  if (!Array.isArray(obj.missingChildNames) || !Array.isArray(obj.photoIds)) throw new Error(msg)
  const missingChildNames = obj.missingChildNames.map(entry => asString(entry, msg))
  const photoIds = obj.photoIds.map((entry) => {
    if (!isBigIntId(entry)) throw new Error(msg)
    return entry
  })
  return {
    id: obj.id,
    organizationId,
    materialId: asPositiveUint32(obj.materialId, msg),
    materialName: asString(obj.materialName, msg),
    inventoryNumber: asNullableString(obj.inventoryNumber, msg),
    qrCode: asNullableString(obj.qrCode, msg),
    actionId: asNullableBigIntId(obj.actionId, msg),
    previousStatus: previousStatus as MaterialStatus,
    previousQuantity: asUint32(obj.previousQuantity, msg),
    status: status as ReturnStatusOption,
    returnedQuantity: obj.returnedQuantity === null || obj.returnedQuantity === undefined ? null : asUint32(obj.returnedQuantity, msg),
    issueTags: asIssueTags(obj.issueTags, msg),
    note: asString(obj.note, msg),
    missingChildNames,
    damageReportId: asNullableBigIntId(obj.damageReportId, msg),
    photoIds,
    returnedByUserId: asNullableBigIntId(obj.returnedByUserId, msg),
    returnedByName: asString(obj.returnedByName, msg),
    returnedAt: asString(obj.returnedAt, msg),
    revision: asPositiveUint32(obj.revision, msg),
    correctedByReturnId: asNullableBigIntId(obj.correctedByReturnId, msg),
    correctionReason: asNullableString(obj.correctionReason, msg),
    correctedAt: asNullableString(obj.correctedAt, msg),
  }
}

export function mapMaterialReturnPage(payload: unknown, organizationId: string): LiveMaterialReturnPage {
  assertOrgId(organizationId)
  const msg = 'Der Rückgabeverlauf konnte nicht validiert werden.'
  const obj = asObject(payload, msg)
  if (obj.organizationId !== organizationId || !Array.isArray(obj.items)) throw new Error(msg)
  const seen = new Set<string>()
  const items = obj.items.map((item) => {
    const mapped = mapMaterialReturn(item, organizationId)
    if (seen.has(mapped.id)) throw new Error(msg)
    seen.add(mapped.id)
    return mapped
  })
  return {
    organizationId,
    items,
    nextBeforeId: asNullableBigIntId(obj.nextBeforeId, msg),
  }
}

export function mapDamageReport(payload: unknown, organizationId: string): LiveDamageReport {
  assertOrgId(organizationId)
  const msg = 'Die Schadensmeldung ist ungültig oder gehört zu einer anderen Organisation.'
  const obj = asObject(payload, msg)
  if (!isBigIntId(obj.id) || obj.organizationId !== organizationId) throw new Error(msg)
  const category = asString(obj.materialCategory, msg)
  const currentStatus = asString(obj.materialCurrentStatus, msg)
  const materialStatus = asString(obj.materialStatus, msg)
  const repairStatus = asString(obj.repairStatus, msg)
  if (
    !ALLOWED_CATEGORIES.includes(category as MaterialCategory)
    || !ALLOWED_MATERIAL_STATUSES.includes(currentStatus as MaterialStatus)
    || !ALLOWED_MATERIAL_STATUSES.includes(materialStatus as MaterialStatus)
    || !ALLOWED_REPAIR_STATUSES.includes(repairStatus as RepairStatus)
    || !Array.isArray(obj.photos)
  ) {
    throw new Error(msg)
  }
  const seenPhotoIds = new Set<string>()
  const photos = obj.photos.map((photo) => {
    const mapped = mapDamagePhoto(photo, obj.id as string)
    if (seenPhotoIds.has(mapped.id)) throw new Error(msg)
    seenPhotoIds.add(mapped.id)
    return mapped
  })
  return {
    id: obj.id,
    organizationId,
    materialId: asPositiveUint32(obj.materialId, msg),
    materialName: asString(obj.materialName, msg),
    inventoryNumber: asNullableString(obj.inventoryNumber, msg),
    materialLocation: asString(obj.materialLocation, msg),
    materialCategory: category as MaterialCategory,
    materialQuantity: asUint32(obj.materialQuantity, msg),
    materialTargetQuantity: obj.materialTargetQuantity === null || obj.materialTargetQuantity === undefined
      ? null
      : asUint32(obj.materialTargetQuantity, msg),
    materialCurrentStatus: currentStatus as MaterialStatus,
    materialRevision: asPositiveUint32(obj.materialRevision, msg),
    returnId: asNullableBigIntId(obj.returnId, msg),
    actionId: asNullableBigIntId(obj.actionId, msg),
    reportedByUserId: asNullableBigIntId(obj.reportedByUserId, msg),
    reportedByName: asString(obj.reportedByName, msg),
    assignedToUserId: asNullableBigIntId(obj.assignedToUserId, msg),
    assignedToName: asNullableString(obj.assignedToName, msg),
    title: asString(obj.title, msg),
    description: asString(obj.description, msg),
    materialStatus: materialStatus as MaterialStatus,
    issueTags: asIssueTags(obj.issueTags, msg),
    repairStatus: repairStatus as RepairStatus,
    resolutionNote: asNullableString(obj.resolutionNote, msg),
    resolvedByUserId: asNullableBigIntId(obj.resolvedByUserId, msg),
    resolvedByName: asNullableString(obj.resolvedByName, msg),
    resolvedAt: asNullableString(obj.resolvedAt, msg),
    revision: asPositiveUint32(obj.revision, msg),
    createdAt: asString(obj.createdAt, msg),
    updatedAt: asString(obj.updatedAt, msg),
    photos,
  }
}

export function mapDamageReportPage(payload: unknown, organizationId: string): LiveDamageReportPage {
  assertOrgId(organizationId)
  const msg = 'Die Schadensmeldungen konnten nicht validiert werden.'
  const obj = asObject(payload, msg)
  if (obj.organizationId !== organizationId || !Array.isArray(obj.items)) throw new Error(msg)
  const seen = new Set<string>()
  const items = obj.items.map((item) => {
    const mapped = mapDamageReport(item, organizationId)
    if (seen.has(mapped.id)) throw new Error(msg)
    seen.add(mapped.id)
    return mapped
  })
  return {
    organizationId,
    items,
    nextBeforeId: asNullableBigIntId(obj.nextBeforeId, msg),
  }
}

export function mapCreateReturnResponse(payload: unknown, organizationId: string): LiveCreateReturnResponse {
  assertOrgId(organizationId)
  const msg = 'Die Rückgabeantwort konnte nicht validiert werden.'
  const obj = asObject(payload, msg)
  return {
    returnEntry: mapMaterialReturn(obj.returnEntry, organizationId),
    material: mapScannerMaterial(obj.material, organizationId),
    damageReport: obj.damageReport === null || obj.damageReport === undefined
      ? null
      : mapDamageReport(obj.damageReport, organizationId),
    action: obj.action === null || obj.action === undefined ? null : mapScannerAction(obj.action),
  }
}

export function mapUndoReturnResponse(payload: unknown, organizationId: string): LiveUndoReturnResponse {
  assertOrgId(organizationId)
  const msg = 'Die Antwort zur zurückgenommenen Rückgabe konnte nicht validiert werden.'
  const obj = asObject(payload, msg)
  return {
    material: mapScannerMaterial(obj.material, organizationId),
    action: obj.action === null || obj.action === undefined ? null : mapScannerAction(obj.action),
    archivedDamageReportId: asNullableBigIntId(obj.archivedDamageReportId, msg),
  }
}

/** Muss zu UndoHours im Backend passen. */
export const UNDO_WINDOW_MS = 12 * 60 * 60 * 1000

/** Ob eine eigene Rückgabe noch zurückgenommen werden kann. Verbindlich prüft das der Server. */
export function isReturnUndoable(
  entry: {
    returnedAt: string
    reportedOnly?: boolean
    correctedByReturnId?: string | null
    correctionReason?: string | null
  },
  now = Date.now(),
): boolean {
  return !entry.reportedOnly && !entry.correctedByReturnId && !entry.correctionReason
    && now - Date.parse(entry.returnedAt) < UNDO_WINDOW_MS
}

export function scannerDamageErrorMessage(
  error: unknown,
  fallback = 'Die Anfrage konnte nicht verarbeitet werden. Bitte versuche es erneut.',
): string {
  const failure = error as {
    statusCode?: number
    status?: number
    data?: { detail?: string; message?: string }
  } | null
  const rawMessage = failure?.data?.detail ?? failure?.data?.message
  const serverMessage = typeof rawMessage === 'string' ? rawMessage.trim() : ''
  const code = failure?.statusCode ?? failure?.status
  switch (code) {
    case 400:
      return serverMessage || 'Bitte prüfe deine Eingaben.'
    case 401:
      return 'Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.'
    case 403:
      return serverMessage || 'Du hast keine Berechtigung für diese Aktion.'
    case 404:
      return serverMessage || 'Der gesuchte Eintrag wurde nicht gefunden.'
    case 409:
      return serverMessage || 'Der Eintrag wurde zwischenzeitlich geändert. Bitte lade ihn erneut.'
    case 413:
      return serverMessage || 'Das Foto ist zu groß (maximal 5 MB).'
    case 415:
      return serverMessage || 'Nur JPEG-, PNG- und WebP-Fotos sind erlaubt.'
    default:
      if (error instanceof Error && error.message && !code) {
        return error.message
      }
      return fallback
  }
}

export function emptyScopedReadState<T>(): ScopedReadState<T> {
  return { status: 'idle', data: null, error: '' }
}

export function createScopedReadSession<T>(
  getContext: () => ScopedReadContext | null,
  request: (organizationId: string, signal: AbortSignal) => Promise<unknown>,
  mapResponse: (payload: unknown, organizationId: string) => T,
  publish: (state: ScopedReadState<T>) => void,
  errorFallback = 'Die Daten konnten nicht geladen werden. Bitte versuche es erneut.',
) {
  let generation = 0
  let controller: AbortController | undefined

  function invalidate() {
    generation++
    controller?.abort()
    controller = undefined
    publish(emptyScopedReadState<T>())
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
      return generation === ticket && !abort.signal.aborted
        && next?.userId === userId && next.organizationId === organizationId
    }

    if (!silent) publish({ status: 'loading', data: null, error: '' })
    try {
      const raw = await request(organizationId, abort.signal)
      if (!isCurrent()) return
      const data = mapResponse(raw, organizationId)
      if (isCurrent()) {
        publish({ status: 'ready', data, error: '' })
      }
    }
    catch (error) {
      if (isCurrent() && !silent) {
        publish({
          status: 'error',
          data: null,
          error: scannerDamageErrorMessage(error, errorFallback),
        })
      }
    }
    finally {
      if (controller === abort) {
        controller = undefined
      }
    }
  }

  return { load, invalidate }
}
