import { computed, onScopeDispose, ref, watch } from 'vue'
import type { Material, MaterialStatus } from '@/components/material/materialConfig'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { usePermissions } from '@/composables/usePermissions'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { useScopedFeatureState } from '@/composables/useScopedFeatureState'
import { isValidRealtimeId } from '@/lib/realtimeEvents'
import {
  canTransitionRepairStatus,
  canUpdateDamageMaterialStatus,
  createScopedReadSession,
  damagePhotoUrl,
  emptyScopedReadState,
  extractCodeFromQrPayload,
  isBigIntId,
  mapCreateReturnResponse,
  mapDamageReport,
  mapDamageReportPage,
  mapMaterialReturnPage,
  mapScannerMaterial,
  normalizeQrCode,
  scannerDamageErrorMessage,
  type CorrectLiveReturnPayload,
  type LiveDamageReport,
  type LiveMaterialReturn,
  type LiveScannerMaterial,
  type RepairStatus,
  type ReturnIssueTag,
  type ReturnStatusOption,
  type ScopedReadState,
} from '@/lib/scannerDamagesModel'
import { fileToDamagePhotoPayload, scannerDamagesApi } from '@/services/scannerDamagesApi'

export { extractCodeFromQrPayload }
export type { RepairStatus, ReturnIssueTag, ReturnStatusOption }

export type ReturnMode = 'single' | 'action'

export const RETURN_ISSUE_TAG_LABELS: Record<ReturnIssueTag, string> = {
  riss_bruch: 'Riss / Bruch',
  teil_fehlt: 'Teil fehlt',
  funktion_defekt: 'Funktion defekt',
  verschmutzt: 'Stark verschmutzt',
  leer: 'Leer / aufgebraucht',
}

export interface ReturnableMaterial extends Material {
  qrCode: string
  returnedAt?: string
  returnOutcome?: ReturnStatusOption
  lastReturnNote?: string
}

export interface ReturnActionSession {
  id: string
  actionName: string
  dateRange: string
  itemIds: number[]
}

export interface MaterialReturnPayload {
  materialId: number
  materialRevision?: number
  actionId?: string
  status: ReturnStatusOption
  returnedQuantity?: number
  issueTags: ReturnIssueTag[]
  note: string
  missingChildIds?: number[]
  photoFile?: File | null
  photoPreviewUrl?: string | null
  returnedBy: string
  clientTimestamp: string
}

export interface MaterialReturnRecord {
  id: string
  materialId: number
  materialName: string
  inventoryNumber?: string
  qrCode?: string
  actionId?: string
  previousStatus: MaterialStatus
  previousQuantity: number
  status: ReturnStatusOption
  returnedQuantity?: number
  issueTags: ReturnIssueTag[]
  note: string
  missingChildNames: string[]
  photoPreviewUrl?: string | null
  photoName?: string | null
  returnedBy: string
  returnedAt: string
  revision?: number
  correctedByReturnId?: string | null
  correctionReason?: string | null
  correctedAt?: string | null
  damageReportId?: string | null
  returnedByUserId?: string | null
  /** Nur ein Mangel gemeldet, das Material wurde dabei nicht zurückgegeben */
  reportedOnly?: boolean
}

export interface MaterialDamagePayload {
  material: ReturnableMaterial
  actionId?: string
  status: ReturnStatusOption
  issueTags: ReturnIssueTag[]
  note: string
  photoFile?: File | null
  photoPreviewUrl?: string | null
}

/** Muss zu MaxTitleLength im Backend passen. */
const MAX_DAMAGE_TITLE_LENGTH = 150

const EMPTY_ACTION_SESSION: ReturnActionSession = {
  id: '',
  actionName: '',
  dateRange: '',
  itemIds: [],
}

function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase()
}

export function composeReturnNote(
  issueTags: ReturnIssueTag[],
  note: string,
  missingChildNames: string[],
  quantityDiff?: { returned: number; target: number },
): string {
  const parts: string[] = []

  if (issueTags.length > 0) {
    parts.push(issueTags.map(tag => RETURN_ISSUE_TAG_LABELS[tag]).join(', '))
  }

  if (quantityDiff && quantityDiff.returned < quantityDiff.target) {
    const missing = quantityDiff.target - quantityDiff.returned
    parts.push(`${missing} Stk. fehlen (${quantityDiff.returned}/${quantityDiff.target} zurück)`)
  }

  if (missingChildNames.length > 0) {
    parts.push(`Fehlt in Kiste: ${missingChildNames.join(', ')}`)
  }

  const trimmed = note.trim()
  if (trimmed) {
    parts.push(trimmed)
  }

  return parts.join(' · ')
}

function toReturnableMaterial(dto: LiveScannerMaterial): ReturnableMaterial {
  return {
    id: dto.id,
    revision: dto.revision,
    name: dto.name,
    quantity: dto.quantity,
    targetQuantity: dto.targetQuantity ?? undefined,
    parentId: dto.parentId,
    category: dto.category,
    location: dto.location,
    status: dto.status,
    inventoryNumber: dto.inventoryNumber ?? undefined,
    qrCode: dto.qrCode ?? dto.inventoryNumber ?? String(dto.id),
    isContainer: dto.isContainer,
    children: dto.children.map(child => toReturnableMaterial(child)),
  }
}

function toMaterialReturnRecord(dto: LiveMaterialReturn): MaterialReturnRecord {
  const firstPhotoId = dto.photoIds[0]
  return {
    id: dto.id,
    materialId: dto.materialId,
    materialName: dto.materialName,
    inventoryNumber: dto.inventoryNumber ?? undefined,
    qrCode: dto.qrCode ?? undefined,
    actionId: dto.actionId ?? undefined,
    previousStatus: dto.previousStatus,
    previousQuantity: dto.previousQuantity,
    status: dto.status,
    returnedQuantity: dto.returnedQuantity ?? undefined,
    issueTags: dto.issueTags,
    note: dto.note,
    missingChildNames: dto.missingChildNames,
    photoPreviewUrl: firstPhotoId ? damagePhotoUrl(dto.organizationId, firstPhotoId) : null,
    photoName: firstPhotoId ? `Schadensfoto ${firstPhotoId}` : null,
    returnedBy: dto.returnedByName,
    returnedAt: dto.returnedAt,
    revision: dto.revision,
    correctedByReturnId: dto.correctedByReturnId,
    correctionReason: dto.correctionReason,
    correctedAt: dto.correctedAt,
    damageReportId: dto.damageReportId,
    returnedByUserId: dto.returnedByUserId,
  }
}

function toReturnableFromDamage(report: LiveDamageReport): ReturnableMaterial {
  return {
    id: report.materialId,
    revision: report.materialRevision,
    name: report.materialName,
    quantity: report.materialQuantity,
    targetQuantity: report.materialTargetQuantity ?? undefined,
    category: report.materialCategory,
    location: report.materialLocation,
    status: report.materialCurrentStatus,
    inventoryNumber: report.inventoryNumber ?? undefined,
    qrCode: report.inventoryNumber ?? String(report.materialId),
    lastReturnNote: report.description || report.title,
  }
}

function toRecordFromDamage(report: LiveDamageReport): MaterialReturnRecord {
  const firstPhoto = report.photos[0]
  return {
    id: report.id,
    materialId: report.materialId,
    materialName: report.materialName,
    inventoryNumber: report.inventoryNumber ?? undefined,
    actionId: report.actionId ?? undefined,
    previousStatus: report.materialStatus,
    previousQuantity: report.materialQuantity,
    status: (
      ['Im Lager', 'Beschädigt', 'Defekt', 'Überprüfen', 'Verbraucht', 'Leer'].includes(report.materialStatus)
        ? report.materialStatus
        : 'Beschädigt'
    ) as ReturnStatusOption,
    issueTags: report.issueTags,
    note: report.description || report.title,
    missingChildNames: [],
    photoPreviewUrl: firstPhoto ? damagePhotoUrl(report.organizationId, firstPhoto.id) : null,
    photoName: firstPhoto?.fileName ?? null,
    returnedBy: report.reportedByName,
    returnedAt: report.createdAt,
    revision: report.revision,
    damageReportId: report.id,
    returnedByUserId: report.reportedByUserId,
  }
}

export function useMaterialReturn() {
  const { user, activeOrganization, frontendOnly } = useCurrentUser()
  const { hasPermission } = usePermissions()
  const { isModuleEnabled } = useOrganizationModules()

  const materials = useScopedFeatureState<ReturnableMaterial[]>(
    'material-return:materials',
    () => [],
  )

  const records = useScopedFeatureState<MaterialReturnRecord[]>(
    'material-return:records',
    () => [],
  )

  const activeAction = useScopedFeatureState<ReturnActionSession>(
    'material-return:active-action',
    () => structuredClone(EMPTY_ACTION_SESSION),
  )

  const demoReturnLoaded = useScopedFeatureState<boolean>(
    'material-return:demo-loaded',
    () => false,
  )
  if (import.meta.dev && frontendOnly && !demoReturnLoaded.value) {
    demoReturnLoaded.value = true
    void import('@/mocks/materialReturn').then(({ INITIAL_MOCK_MATERIALS, MOCK_ACTION_SESSION }) => {
      if (materials.value.length === 0) {
        materials.value = structuredClone(INITIAL_MOCK_MATERIALS)
      }
      if (!activeAction.value.id) {
        activeAction.value = structuredClone(MOCK_ACTION_SESSION)
      }
    })
  }

  const damageReports = useScopedFeatureState<LiveDamageReport[]>(
    'material-return:damage-reports',
    () => [],
  )

  const returnsState = useScopedFeatureState<ScopedReadState<LiveMaterialReturn[]>>(
    'material-return:returns-state',
    () => emptyScopedReadState<LiveMaterialReturn[]>(),
  )

  const damagesState = useScopedFeatureState<ScopedReadState<LiveDamageReport[]>>(
    'material-return:damages-state',
    () => emptyScopedReadState<LiveDamageReport[]>(),
  )

  const isSubmitting = ref(false)
  const isLookingUp = ref(false)
  const lastError = ref<string | null>(null)
  const activeActionFilter = ref<string | undefined>(undefined)

  const scannerContext = computed(() => {
    const organizationId = activeOrganization.value?.id
    if (frontendOnly || !user.value.id || !organizationId) return null
    if (!isModuleEnabled('scanner') || !hasPermission('Material.view') || !hasPermission('QRCode.scan')) {
      return null
    }
    return { userId: user.value.id, organizationId }
  })

  const damagesContext = computed(() => {
    const organizationId = activeOrganization.value?.id
    if (frontendOnly || !user.value.id || !organizationId) return null
    if (!isModuleEnabled('damages') || !hasPermission('Damage.view')) {
      return null
    }
    return { userId: user.value.id, organizationId }
  })

  const scannerContextKey = computed(() => scannerContext.value ? JSON.stringify(scannerContext.value) : null)
  const damagesContextKey = computed(() => damagesContext.value ? JSON.stringify(damagesContext.value) : null)

  const returnsSession = createScopedReadSession(
    () => scannerContext.value,
    (organizationId, signal) =>
      scannerDamagesApi.getReturns(
        organizationId,
        activeActionFilter.value ? { actionId: activeActionFilter.value } : undefined,
        signal,
      ),
    (payload, organizationId) => mapMaterialReturnPage(payload, organizationId).items,
    (next) => {
      returnsState.value = next
      if (next.status === 'ready' && next.data) {
        records.value = next.data.map(toMaterialReturnRecord)
      }
      else if (next.status === 'idle' || next.status === 'error') {
        if (!frontendOnly) records.value = []
      }
    },
    'Der Rückgabeverlauf konnte nicht geladen werden.',
  )

  const damagesSession = createScopedReadSession(
    () => damagesContext.value,
    (organizationId, signal) => scannerDamagesApi.getDamages(organizationId, undefined, signal),
    (payload, organizationId) => mapDamageReportPage(payload, organizationId).items,
    (next) => {
      damagesState.value = next
      if (next.status === 'ready' && next.data) {
        damageReports.value = next.data
      }
      else if (next.status === 'idle' || next.status === 'error') {
        if (!frontendOnly) damageReports.value = []
      }
    },
    'Die Schadensmeldungen konnten nicht geladen werden.',
  )

  const realtimeTarget = computed(() => {
    const orgId = activeOrganization.value?.id
    if (frontendOnly || !orgId || !isValidRealtimeId(orgId)) return null
    if (!scannerContext.value && !damagesContext.value) return null
    return { organizationId: orgId }
  })

  useRealtimeEvents({
    target: realtimeTarget,
    onEvent(event) {
      if (event.type === 'scanner.return.changed' && scannerContext.value) {
        void returnsSession.load({ silent: true })
      }
      if (event.type === 'damage.changed' && damagesContext.value) {
        void damagesSession.load({ silent: true })
      }
    },
    onReconnect() {
      if (scannerContext.value && returnsState.value.status === 'ready') {
        void returnsSession.load({ silent: true })
      }
      if (damagesContext.value && damagesState.value.status === 'ready') {
        void damagesSession.load({ silent: true })
      }
    },
  })

  watch(scannerContextKey, () => {
    if (frontendOnly) return
    returnsSession.invalidate()
    materials.value = []
    records.value = []
    lastError.value = null
  }, { flush: 'sync' })

  watch(damagesContextKey, () => {
    if (frontendOnly) return
    damagesSession.invalidate()
    damageReports.value = []
    lastError.value = null
  }, { flush: 'sync' })

  onScopeDispose(() => {
    returnsSession.invalidate()
    damagesSession.invalidate()
  })

  async function loadReturns(actionId?: string): Promise<void> {
    if (frontendOnly) return
    activeActionFilter.value = actionId && isBigIntId(actionId) ? actionId : undefined
    await returnsSession.load()
  }

  async function loadDamages(): Promise<void> {
    if (frontendOnly) return
    await damagesSession.load()
  }

  const canReportDamage = computed(() =>
    frontendOnly || (isModuleEnabled('damages') && hasPermission('Damage.create')),
  )

  /** Rückgaben und reine Mangelmeldungen, neueste zuerst */
  const recentEntries = computed<MaterialReturnRecord[]>(() => {
    if (frontendOnly) return records.value
    const reports = damageReports.value
      .filter(report => !report.returnId
        && (!activeActionFilter.value || report.actionId === activeActionFilter.value))
      .map(report => ({ ...toRecordFromDamage(report), note: report.description, reportedOnly: true }))
    return [...records.value, ...reports]
      .sort((a, b) => Date.parse(b.returnedAt) - Date.parse(a.returnedAt))
  })

  const actionItems = computed(() =>
    activeAction.value.itemIds
      .map(id => materials.value.find(item => item.id === id))
      .filter((item): item is ReturnableMaterial => Boolean(item)),
  )

  const actionProgress = computed(() => {
    if (!frontendOnly) {
      const returned = records.value.filter(r => !r.correctedByReturnId).length
      const issues = records.value.filter(r => !r.correctedByReturnId && r.status !== 'Im Lager').length
      return { total: returned, returned, issues, percent: returned > 0 ? 100 : 0 }
    }

    const total = actionItems.value.length
    const returned = actionItems.value.filter(item => Boolean(item.returnedAt)).length
    const issues = actionItems.value.filter(
      item => item.returnOutcome && item.returnOutcome !== 'Im Lager',
    ).length
    const percent = total > 0 ? Math.round((returned / total) * 100) : 0

    return { total, returned, issues, percent }
  })

  const ISSUE_STATUSES: MaterialStatus[] = [
    'Beschädigt',
    'Defekt',
    'Überprüfen',
    'In Reparatur',
    'Leer',
    'Verbraucht',
  ]

  const openIssues = computed(() => {
    if (!frontendOnly) {
      return damageReports.value
        .filter(report => report.repairStatus !== 'resolved')
        .map(report => ({
          material: toReturnableFromDamage(report),
          latestRecord: toRecordFromDamage(report),
          report,
        }))
    }

    return materials.value
      .filter(item => ISSUE_STATUSES.includes(item.status))
      .map((item) => {
        const latestRecord = records.value.find(record => record.materialId === item.id)
        return {
          material: item,
          latestRecord: latestRecord ?? null,
          report: null as LiveDamageReport | null,
        }
      })
  })

  function upsertCachedMaterial(updated: ReturnableMaterial) {
    const idx = materials.value.findIndex(item => item.id === updated.id)
    if (idx === -1) {
      materials.value = [updated, ...materials.value]
    }
    else {
      const next = [...materials.value]
      next[idx] = updated
      materials.value = next
    }
  }

  async function lookupByCode(rawCode: string): Promise<ReturnableMaterial | null> {
    lastError.value = null
    const extracted = extractCodeFromQrPayload(rawCode)

    if (!frontendOnly) {
      const context = scannerContext.value
      if (!context) {
        lastError.value = 'Keine Berechtigung oder das QR-Scanner-Modul ist deaktiviert.'
        return null
      }
      const normalized = normalizeQrCode(rawCode)
      if (!normalized) {
        lastError.value = 'Bitte gib einen gültigen QR-Code oder eine Inventarnummer ein.'
        return null
      }

      isLookingUp.value = true
      try {
        const raw = await scannerDamagesApi.lookup(context.organizationId, normalized)
        const mapped = mapScannerMaterial(raw, context.organizationId)
        const returnable = toReturnableMaterial(mapped)
        upsertCachedMaterial(returnable)
        return returnable
      }
      catch (error) {
        const status = (error as { statusCode?: number; status?: number } | null)?.statusCode
          ?? (error as { status?: number } | null)?.status
        if (status === 404) {
          return null
        }
        lastError.value = scannerDamageErrorMessage(error, 'Das Material konnte nicht abgerufen werden.')
        return null
      }
      finally {
        isLookingUp.value = false
      }
    }

    const code = normalizeCode(extracted)
    if (!code) return null

    const match = materials.value.find(
      item =>
        normalizeCode(item.qrCode) === code
        || normalizeCode(item.inventoryNumber ?? '') === code
        || String(item.id) === code
        || item.name.toLowerCase().includes(extracted.trim().toLowerCase()),
    )

    return match ?? null
  }

  async function assignQrCode(
    materialId: number,
    qrCode: string | null,
    revision: number,
  ): Promise<ReturnableMaterial> {
    const context = scannerContext.value
    if (frontendOnly || !context) {
      throw new Error('QR-Code-Zuordnung ist nur im Live-Modus mit entsprechender Berechtigung möglich.')
    }
    const normalized = qrCode && qrCode.trim() ? normalizeQrCode(qrCode) : null
    if (qrCode && qrCode.trim() && !normalized) {
      throw new Error('Der QR-Code ist ungültig.')
    }

    isSubmitting.value = true
    lastError.value = null
    try {
      const raw = await scannerDamagesApi.assignQrCode(context.organizationId, materialId, normalized, revision)
      const mapped = toReturnableMaterial(mapScannerMaterial(raw, context.organizationId))
      upsertCachedMaterial(mapped)
      return mapped
    }
    catch (error) {
      const message = scannerDamageErrorMessage(error, 'QR-Code konnte nicht gespeichert werden.')
      lastError.value = message
      throw new Error(message)
    }
    finally {
      isSubmitting.value = false
    }
  }

  async function submitReturn(payload: MaterialReturnPayload): Promise<MaterialReturnRecord> {
    isSubmitting.value = true
    lastError.value = null

    try {
      if (!frontendOnly) {
        const context = scannerContext.value
        if (!context) {
          throw new Error('Keine Berechtigung für die QR-Rückgabe.')
        }

        const target = materials.value.find(item => item.id === payload.materialId)
        const revision = payload.materialRevision ?? target?.revision
        if (!revision) {
          throw new Error('Die Materialversion fehlt. Bitte scanne das Material erneut.')
        }

        const photo = payload.photoFile
          ? await fileToDamagePhotoPayload(payload.photoFile)
          : null

        const actionId = payload.actionId && isBigIntId(payload.actionId) ? payload.actionId : null
        const raw = await scannerDamagesApi.createReturn(context.organizationId, {
          materialId: payload.materialId,
          materialRevision: revision,
          actionId,
          status: payload.status,
          returnedQuantity: payload.returnedQuantity ?? null,
          issueTags: [...payload.issueTags],
          note: payload.note.trim(),
          missingChildIds: payload.missingChildIds ?? [],
          photo,
        })

        const response = mapCreateReturnResponse(raw, context.organizationId)
        upsertCachedMaterial(toReturnableMaterial(response.material))
        const mappedRecord = toMaterialReturnRecord(response.returnEntry)
        revokeRecordPhoto(payload.photoPreviewUrl)
        records.value = [mappedRecord, ...records.value]

        if (response.damageReport) {
          damageReports.value = [
            response.damageReport,
            ...damageReports.value.filter(entry => entry.id !== response.damageReport!.id),
          ]
        }

        return mappedRecord
      }

      const target = materials.value.find(item => item.id === payload.materialId)
      if (!target) {
        throw new Error('Material wurde nicht gefunden.')
      }

      const previousStatus = target.status
      const previousQuantity = target.quantity

      const missingChildNames = (target.children ?? [])
        .filter(child => payload.missingChildIds?.includes(child.id))
        .map(child => child.name)

      const quantityDiff = target.targetQuantity && typeof payload.returnedQuantity === 'number'
        ? { returned: payload.returnedQuantity, target: target.targetQuantity }
        : undefined

      const formattedNote = composeReturnNote(
        payload.issueTags,
        payload.note,
        missingChildNames,
        quantityDiff,
      )

      const record: MaterialReturnRecord = {
        id: `ret-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        materialId: target.id,
        materialName: target.name,
        inventoryNumber: target.inventoryNumber,
        actionId: payload.actionId,
        previousStatus,
        previousQuantity,
        status: payload.status,
        returnedQuantity: payload.returnedQuantity,
        issueTags: [...payload.issueTags],
        note: formattedNote,
        missingChildNames,
        photoPreviewUrl: payload.photoPreviewUrl ?? null,
        photoName: payload.photoFile?.name ?? null,
        returnedBy: payload.returnedBy,
        returnedAt: payload.clientTimestamp,
      }

      target.status = payload.status
      target.returnedAt = payload.clientTimestamp
      target.returnOutcome = payload.status
      target.lastReturnNote = formattedNote || undefined

      if (typeof payload.returnedQuantity === 'number') {
        target.quantity = payload.returnedQuantity
      }

      records.value = [record, ...records.value]
      return record
    }
    catch (error) {
      const message = frontendOnly
        ? (error instanceof Error ? error.message : 'Rückgabe konnte nicht gespeichert werden.')
        : scannerDamageErrorMessage(error, 'Rückgabe konnte nicht gespeichert werden.')
      lastError.value = message
      throw new Error(message)
    }
    finally {
      isSubmitting.value = false
    }
  }

  /** Meldet einen Mangel, ohne das Material zurückzugeben. */
  async function reportDamage(payload: MaterialDamagePayload): Promise<void> {
    const { material } = payload
    // Unterwegs bleibt „Außer Haus“ stehen, sonst ließe sich das Material danach nicht mehr zurückgeben
    const updateMaterialStatus = material.status !== 'Außer Haus' && hasPermission('Material.edit')

    isSubmitting.value = true
    lastError.value = null
    try {
      if (frontendOnly) {
        const target = materials.value.find(item => item.id === material.id)
        records.value = [{
          id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          materialId: material.id,
          materialName: material.name,
          inventoryNumber: material.inventoryNumber,
          previousStatus: material.status,
          previousQuantity: material.quantity,
          status: payload.status,
          issueTags: [...payload.issueTags],
          note: payload.note.trim(),
          missingChildNames: [],
          photoPreviewUrl: payload.photoPreviewUrl ?? null,
          photoName: payload.photoFile?.name ?? null,
          returnedBy: 'Du',
          returnedByUserId: user.value.id,
          returnedAt: new Date().toISOString(),
          reportedOnly: true,
        }, ...records.value]
        if (target && updateMaterialStatus) target.status = payload.status
        return
      }

      const organizationId = activeOrganization.value?.id
      if (!canReportDamage.value || !organizationId) {
        throw new Error('Keine Berechtigung, einen Mangel zu melden.')
      }
      const photo = payload.photoFile ? await fileToDamagePhotoPayload(payload.photoFile) : null
      const raw = await scannerDamagesApi.createDamage(organizationId, {
        materialId: material.id,
        actionId: payload.actionId && isBigIntId(payload.actionId) ? payload.actionId : null,
        title: `${payload.status}: ${material.name}`.slice(0, MAX_DAMAGE_TITLE_LENGTH),
        description: payload.note.trim(),
        materialStatus: payload.status,
        issueTags: [...payload.issueTags],
        photos: photo ? [photo] : [],
        updateMaterialStatus,
      })
      const report = mapDamageReport(raw, organizationId)
      revokeRecordPhoto(payload.photoPreviewUrl)
      damageReports.value = [report, ...damageReports.value.filter(entry => entry.id !== report.id)]
    }
    catch (error) {
      const message = scannerDamageErrorMessage(error, 'Der Mangel konnte nicht gemeldet werden.')
      lastError.value = message
      throw new Error(message)
    }
    finally {
      isSubmitting.value = false
    }
  }

  async function correctReturn(
    returnId: string,
    payload: CorrectLiveReturnPayload,
  ): Promise<MaterialReturnRecord> {
    const context = scannerContext.value
    if (frontendOnly || !context) {
      throw new Error('Korrekturen sind nur im Live-Modus verfügbar.')
    }

    isSubmitting.value = true
    lastError.value = null
    try {
      const raw = await scannerDamagesApi.correctReturn(context.organizationId, returnId, payload)
      const response = mapCreateReturnResponse(raw, context.organizationId)
      upsertCachedMaterial(toReturnableMaterial(response.material))
      await returnsSession.load()
      return toMaterialReturnRecord(response.returnEntry)
    }
    catch (error) {
      const message = scannerDamageErrorMessage(error, 'Korrektur konnte nicht gespeichert werden.')
      lastError.value = message
      throw new Error(message)
    }
    finally {
      isSubmitting.value = false
    }
  }

  async function updateDamageReportStatus(
    damageId: string,
    revision: number,
    nextRepairStatus: RepairStatus,
    options?: { resolutionNote?: string | null; updateMaterialStatus?: boolean; materialStatus?: MaterialStatus },
  ): Promise<LiveDamageReport> {
    const context = damagesContext.value
    if (frontendOnly || !context) {
      throw new Error('Keine Berechtigung für Schadensmeldungen.')
    }

    isSubmitting.value = true
    lastError.value = null
    try {
      const raw = await scannerDamagesApi.updateDamageStatus(context.organizationId, damageId, {
        revision,
        repairStatus: nextRepairStatus,
        resolutionNote: options?.resolutionNote ?? null,
        // Ohne Recht auf Material wird nur die Meldung geändert.
        updateMaterialStatus: (options?.updateMaterialStatus ?? true)
          && canUpdateDamageMaterialStatus(nextRepairStatus, options?.materialStatus, hasPermission('Material.edit')),
        materialStatus: options?.materialStatus,
      })
      const updated = mapDamageReport(raw, context.organizationId)
      damageReports.value = damageReports.value.map(entry => (entry.id === updated.id ? updated : entry))
      return updated
    }
    catch (error) {
      const message = scannerDamageErrorMessage(error, 'Reparaturstatus konnte nicht gespeichert werden.')
      lastError.value = message
      throw new Error(message)
    }
    finally {
      isSubmitting.value = false
    }
  }

  async function archiveDamageReport(damageId: string, revision: number): Promise<void> {
    const context = damagesContext.value
    if (frontendOnly || !context) {
      throw new Error('Keine Berechtigung zum Löschen von Schadensmeldungen.')
    }

    isSubmitting.value = true
    lastError.value = null
    try {
      await scannerDamagesApi.archiveDamage(context.organizationId, damageId, revision)
      damageReports.value = damageReports.value.filter(entry => entry.id !== damageId)
    }
    catch (error) {
      const message = scannerDamageErrorMessage(error, 'Schadensmeldung konnte nicht gelöscht werden.')
      lastError.value = message
      throw new Error(message)
    }
    finally {
      isSubmitting.value = false
    }
  }

  function canChangeDamageStatus(report: LiveDamageReport, target: RepairStatus): boolean {
    const isOwner = Boolean(report.reportedByUserId && user.value.id && report.reportedByUserId === user.value.id)
    return canTransitionRepairStatus(report.repairStatus, target, {
      canEdit: hasPermission('Damage.edit'),
      canEditOwn: hasPermission('Damage.edit.own'),
      canResolve: hasPermission('Damage.resolve'),
      canReopen: hasPermission('Damage.reopen'),
      isOwner,
    })
  }

  function canDeleteDamageReport(report: LiveDamageReport): boolean {
    const isOwner = Boolean(report.reportedByUserId && user.value.id && report.reportedByUserId === user.value.id)
    return hasPermission('Damage.delete') || (isOwner && hasPermission('Damage.delete.own'))
  }

  async function updateIssueStatus(
    materialId: number,
    nextStatus: Extract<MaterialStatus, 'Im Lager' | 'In Reparatur'>,
  ): Promise<boolean> {
    if (!frontendOnly) {
      const report = damageReports.value.find(
        entry => entry.materialId === materialId && entry.repairStatus !== 'resolved',
      )
      if (!report) return false
      const targetRepairStatus: RepairStatus = nextStatus === 'Im Lager' ? 'resolved' : 'in_repair'
      await updateDamageReportStatus(report.id, report.revision, targetRepairStatus, {
        updateMaterialStatus: true,
        materialStatus: nextStatus,
      })
      return true
    }

    const target = materials.value.find(item => item.id === materialId)
    if (!target) return false

    target.status = nextStatus
    if (nextStatus === 'Im Lager') {
      target.returnOutcome = 'Im Lager'
      target.lastReturnNote = undefined
      if (typeof target.targetQuantity === 'number') {
        target.quantity = target.targetQuantity
      }
    }

    return true
  }

  function revokeRecordPhoto(url?: string | null) {
    if (typeof window !== 'undefined' && url && url.startsWith('blob:')) {
      URL.revokeObjectURL(url)
    }
  }

  async function undoReturn(recordId: string): Promise<boolean> {
    if (!frontendOnly) {
      lastError.value = 'Rückgaben können im Live-Modus nur korrigiert, nicht gelöscht werden.'
      return false
    }

    const index = records.value.findIndex(entry => entry.id === recordId)
    if (index === -1) return false

    const record = records.value[index]
    if (!record) return false

    const target = materials.value.find(item => item.id === record.materialId)
    if (target) {
      target.status = record.previousStatus
      target.quantity = record.previousQuantity
      target.returnedAt = undefined
      target.returnOutcome = undefined
      target.lastReturnNote = undefined
    }

    revokeRecordPhoto(record.photoPreviewUrl)
    records.value = records.value.filter(entry => entry.id !== recordId)
    return true
  }

  function resetDemo() {
    if (!import.meta.dev || !frontendOnly) return
    for (const record of records.value) {
      revokeRecordPhoto(record.photoPreviewUrl)
    }
    void import('@/mocks/materialReturn').then(({ INITIAL_MOCK_MATERIALS }) => {
      materials.value = structuredClone(INITIAL_MOCK_MATERIALS)
    })
    records.value = []
    lastError.value = null
  }

  function getRecordsForMaterial(material: { id: number; inventoryNumber?: string }): MaterialReturnRecord[] {
    const normalizedInv = material.inventoryNumber ? normalizeCode(material.inventoryNumber) : ''
    return records.value.filter(record =>
      record.materialId === material.id
      || Boolean(normalizedInv && record.inventoryNumber && normalizeCode(record.inventoryNumber) === normalizedInv),
    )
  }

  return {
    frontendOnly,
    materials,
    records,
    damageReports,
    returnsState,
    damagesState,
    openIssues,
    activeAction,
    actionItems,
    actionProgress,
    isSubmitting,
    isLookingUp,
    lastError,
    scannerContext,
    damagesContext,
    loadReturns,
    loadDamages,
    lookupByCode,
    assignQrCode,
    submitReturn,
    reportDamage,
    canReportDamage,
    recentEntries,
    correctReturn,
    updateDamageReportStatus,
    archiveDamageReport,
    canChangeDamageStatus,
    canDeleteDamageReport,
    updateIssueStatus,
    undoReturn,
    resetDemo,
    getRecordsForMaterial,
  }
}
