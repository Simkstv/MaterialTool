import type { Material, MaterialStatus } from '@/components/material/materialConfig'
import { useScopedFeatureState } from '@/composables/useScopedFeatureState'

export type ReturnMode = 'single' | 'action'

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

/**
 * Request-DTO für die spätere Backend-Anbindung (z. B. POST /api/materials/{id}/return).
 * Foto kann später direkt als FormData-Upload (photoFile) oder separater Asset-Upload gesendet werden.
 */
export interface MaterialReturnPayload {
  materialId: number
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

/**
 * Gespeicherter Rückgabe-Eintrag (entspricht dem Response-DTO vom Backend).
 */
export interface MaterialReturnRecord {
  id: string
  materialId: number
  materialName: string
  inventoryNumber?: string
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
}

const INITIAL_MOCK_MATERIALS: ReturnableMaterial[] = [
  {
    id: 101,
    name: 'Kothe 1',
    quantity: 1,
    targetQuantity: 1,
    category: 'zelt',
    icon: 'Kothe',
    location: 'Regal A1',
    status: 'Außer Haus',
    inventoryNumber: 'KOT-001',
    qrCode: 'KOT-001',
    nextBooking: { actionName: 'Sommerlager 2026', dateRange: '14.–20. Aug.' },
  },
  {
    id: 102,
    name: 'Jurte Groß',
    quantity: 1,
    targetQuantity: 1,
    category: 'zelt',
    icon: 'Jurte',
    location: 'Regal A2',
    status: 'Außer Haus',
    inventoryNumber: 'JUR-002',
    qrCode: 'JUR-002',
    nextBooking: { actionName: 'Sommerlager 2026', dateRange: '14.–20. Aug.' },
  },
  {
    id: 103,
    name: 'Küchenkiste Nord',
    quantity: 1,
    targetQuantity: 1,
    category: 'kueche',
    icon: 'Kiste',
    location: 'Regal B1',
    status: 'Außer Haus',
    inventoryNumber: 'KIS-001',
    qrCode: 'KIS-001',
    isContainer: true,
    nextBooking: { actionName: 'Sommerlager 2026', dateRange: '14.–20. Aug.' },
    children: [
      { id: 1031, name: 'Großer Topf (20L)', quantity: 1, category: 'kueche', icon: 'Topf', location: 'Kiste Nord', status: 'Außer Haus' },
      { id: 1032, name: 'Besteckset (24-tlg.)', quantity: 1, category: 'kueche', icon: 'Besteck', location: 'Kiste Nord', status: 'Außer Haus' },
      { id: 1033, name: 'Schneidemesser-Set', quantity: 3, targetQuantity: 3, category: 'kueche', icon: 'Messer', location: 'Kiste Nord', status: 'Außer Haus' },
      { id: 1034, name: 'Gaskocher 2-flammig', quantity: 1, category: 'kueche', icon: 'Feuer', location: 'Kiste Nord', status: 'Außer Haus' },
    ],
  },
  {
    id: 104,
    name: 'Heringe-Sack (groß)',
    quantity: 20,
    targetQuantity: 20,
    category: 'zelt',
    icon: 'Heringe',
    location: 'Box C3',
    status: 'Außer Haus',
    inventoryNumber: 'HER-004',
    qrCode: 'HER-004',
    nextBooking: { actionName: 'Sommerlager 2026', dateRange: '14.–20. Aug.' },
  },
  {
    id: 105,
    name: 'Gasflasche 11kg',
    quantity: 1,
    targetQuantity: 1,
    category: 'sonstiges',
    icon: 'Feuer',
    location: 'Außenkäfig',
    status: 'Außer Haus',
    inventoryNumber: 'GAS-001',
    qrCode: 'GAS-001',
    nextBooking: { actionName: 'Sommerlager 2026', dateRange: '14.–20. Aug.' },
  },
  {
    id: 106,
    name: 'Werkzeugkoffer Basis',
    quantity: 1,
    targetQuantity: 1,
    category: 'tools',
    icon: 'Hammer',
    location: 'Werkstatt',
    status: 'Im Lager',
    inventoryNumber: 'WRK-007',
    qrCode: 'WRK-007',
  },
]

const MOCK_ACTION_SESSION: ReturnActionSession = {
  id: 'act-sommerlager-2026',
  actionName: 'Sommerlager 2026',
  dateRange: '14.–20. Aug. 2026',
  itemIds: [101, 102, 103, 104, 105],
}

function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase()
}

/**
 * Extrahiert einen Material-Code sowohl aus Klartext ("KOT-001")
 * als auch aus QR-Deep-Links ("https://.../scanner?code=KOT-001").
 */
export function extractCodeFromQrPayload(rawPayload: string): string {
  const trimmed = rawPayload.trim()
  if (!trimmed) return ''

  try {
    const parsedUrl = new URL(trimmed)
    const codeParam = parsedUrl.searchParams.get('code')
    if (codeParam?.trim()) {
      return codeParam.trim()
    }
    const lastSegment = parsedUrl.pathname.split('/').filter(Boolean).pop()
    if (lastSegment && lastSegment.toLowerCase() !== 'scanner') {
      return decodeURIComponent(lastSegment)
    }
  }
  catch {
    // Kein URL-Format — direkt als Code verwenden
  }

  return trimmed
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

export function useMaterialReturn() {
  const materials = useScopedFeatureState<ReturnableMaterial[]>(
    'material-return:materials',
    () => structuredClone(INITIAL_MOCK_MATERIALS),
  )

  const records = useScopedFeatureState<MaterialReturnRecord[]>(
    'material-return:records',
    () => [],
  )

  const activeAction = useScopedFeatureState<ReturnActionSession>(
    'material-return:active-action',
    () => structuredClone(MOCK_ACTION_SESSION),
  )

  const isSubmitting = ref(false)
  const lastError = ref<string | null>(null)

  const actionItems = computed(() =>
    activeAction.value.itemIds
      .map(id => materials.value.find(item => item.id === id))
      .filter((item): item is ReturnableMaterial => Boolean(item)),
  )

  const actionProgress = computed(() => {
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

  const openIssues = computed(() =>
    materials.value
      .filter(item => ISSUE_STATUSES.includes(item.status))
      .map((item) => {
        const latestRecord = records.value.find(record => record.materialId === item.id)
        return {
          material: item,
          latestRecord: latestRecord ?? null,
        }
      }),
  )

  /**
   * TODO (Backend-Anbindung):
   * Ersetzen durch: await $fetch(`/api/materials/${materialId}/status`, { method: 'PATCH', body: { status: nextStatus } })
   */
  async function updateIssueStatus(
    materialId: number,
    nextStatus: Extract<MaterialStatus, 'Im Lager' | 'In Reparatur'>,
  ): Promise<boolean> {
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

  /**
   * TODO (Backend-Anbindung):
   * Ersetzen durch: await $fetch<ReturnableMaterial>(`/api/materials/by-code/${encodeURIComponent(normalized)}`)
   */
  async function lookupByCode(rawCode: string): Promise<ReturnableMaterial | null> {
    lastError.value = null
    const extracted = extractCodeFromQrPayload(rawCode)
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

  /**
   * TODO (Backend-Anbindung):
   * Ersetzen durch FormData-POST an `/api/materials/${payload.materialId}/return`
   * (mit JSON-Feldern + optionalem `photoFile`) und Antwort als `MaterialReturnRecord`.
   */
  async function submitReturn(payload: MaterialReturnPayload): Promise<MaterialReturnRecord> {
    isSubmitting.value = true
    lastError.value = null

    try {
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
      lastError.value = error instanceof Error ? error.message : 'Rückgabe konnte nicht gespeichert werden.'
      throw error
    }
    finally {
      isSubmitting.value = false
    }
  }

  function revokeRecordPhoto(url?: string | null) {
    if (typeof window !== 'undefined' && url && url.startsWith('blob:')) {
      URL.revokeObjectURL(url)
    }
  }

  /**
   * TODO (Backend-Anbindung):
   * Ersetzen durch: await $fetch(`/api/material-returns/${recordId}`, { method: 'DELETE' })
   */
  async function undoReturn(recordId: string): Promise<boolean> {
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
    for (const record of records.value) {
      revokeRecordPhoto(record.photoPreviewUrl)
    }
    materials.value = structuredClone(INITIAL_MOCK_MATERIALS)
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
    materials,
    records,
    openIssues,
    activeAction,
    actionItems,
    actionProgress,
    isSubmitting,
    lastError,
    lookupByCode,
    submitReturn,
    updateIssueStatus,
    undoReturn,
    resetDemo,
    getRecordsForMaterial,
  }
}
