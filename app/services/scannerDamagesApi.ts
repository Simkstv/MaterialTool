import {
  assertBigIntId,
  damagesBasePath,
  scannerBasePath,
  type CorrectLiveReturnPayload,
  type CreateLiveReturnPayload,
  type DamagePhotoMimeType,
  type DamagePhotoUploadPayload,
  type RepairStatus,
  type UpdateDamageStatusPayload,
  validateDamagePhotoMeta,
} from '@/lib/scannerDamagesModel'
import { realtimeClientHeaders } from '@/lib/realtimeEvents'

const options = { credentials: 'same-origin', cache: 'no-store', retry: 0, timeout: 30_000 } as const
function mutationOptions() {
  return { ...options, headers: realtimeClientHeaders() }
}

function assertUint32(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 1 || value > 4294967295) {
    throw new Error(`Ungültige ${label}.`)
  }
  return value
}

export async function fileToDamagePhotoPayload(file: File): Promise<DamagePhotoUploadPayload> {
  const check = validateDamagePhotoMeta(file)
  if (!check.valid) {
    throw new Error(check.error || 'Ungültiges Foto.')
  }
  const buffer = await file.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0)
  }
  return {
    fileName: file.name || 'schadensfoto',
    contentType: file.type.trim().toLowerCase() as DamagePhotoMimeType,
    base64Data: btoa(binary),
  }
}

export const scannerDamagesApi = {
  lookup(organizationId: string, code: string, signal?: AbortSignal): Promise<unknown> {
    return $fetch(`${scannerBasePath(organizationId)}/lookup`, {
      ...options,
      signal,
      query: { code },
    })
  },

  getActions(organizationId: string, signal?: AbortSignal): Promise<unknown> {
    return $fetch(`${scannerBasePath(organizationId)}/actions`, { ...options, signal })
  },

  getOpenItems(organizationId: string, actionId: string): Promise<unknown> {
    return $fetch(`${scannerBasePath(organizationId)}/actions/${assertBigIntId(actionId, 'Aktions-ID')}/open-items`, options)
  },

  assignQrCode(organizationId: string, materialId: number, qrCode: string | null, revision: number): Promise<unknown> {
    return $fetch(`${scannerBasePath(organizationId)}/materials/${assertUint32(materialId, 'Material-ID')}/qr-code`, {
      ...mutationOptions(),
      method: 'PUT',
      body: { qrCode, revision },
    })
  },

  getReturns(
    organizationId: string,
    query?: { materialId?: number; actionId?: string; beforeId?: string },
    signal?: AbortSignal,
  ): Promise<unknown> {
    return $fetch(`${scannerBasePath(organizationId)}/returns`, {
      ...options,
      signal,
      query,
    })
  },

  createReturn(organizationId: string, payload: CreateLiveReturnPayload): Promise<unknown> {
    return $fetch(`${scannerBasePath(organizationId)}/returns`, {
      ...mutationOptions(),
      method: 'POST',
      body: payload,
    })
  },

  correctReturn(organizationId: string, returnId: string, payload: CorrectLiveReturnPayload): Promise<unknown> {
    return $fetch(`${scannerBasePath(organizationId)}/returns/${assertBigIntId(returnId, 'Rückgabe-ID')}/correct`, {
      ...mutationOptions(),
      method: 'POST',
      body: payload,
    })
  },

  undoReturn(organizationId: string, returnId: string, expectedRevision: number): Promise<unknown> {
    return $fetch(`${scannerBasePath(organizationId)}/returns/${assertBigIntId(returnId, 'Rückgabe-ID')}/undo`, {
      ...mutationOptions(),
      method: 'POST',
      body: { expectedRevision },
    })
  },

  getDamages(
    organizationId: string,
    query?: { repairStatus?: RepairStatus; materialId?: number; actionId?: string; beforeId?: string },
    signal?: AbortSignal,
  ): Promise<unknown> {
    return $fetch(damagesBasePath(organizationId), {
      ...options,
      signal,
      query,
    })
  },

  createDamage(
    organizationId: string,
    payload: {
      materialId: number
      actionId?: string | null
      returnId?: string | null
      title: string
      description: string
      materialStatus?: string
      issueTags?: string[]
      photos?: DamagePhotoUploadPayload[]
      updateMaterialStatus?: boolean
    },
  ): Promise<unknown> {
    return $fetch(damagesBasePath(organizationId), {
      ...mutationOptions(),
      method: 'POST',
      body: payload,
    })
  },

  updateDamage(
    organizationId: string,
    damageId: string,
    payload: {
      revision: number
      title?: string
      description?: string
      materialStatus?: string
      issueTags?: string[]
      addPhotos?: DamagePhotoUploadPayload[]
      removePhotoIds?: string[]
    },
  ): Promise<unknown> {
    return $fetch(`${damagesBasePath(organizationId)}/${assertBigIntId(damageId, 'Schadens-ID')}`, {
      ...mutationOptions(),
      method: 'PUT',
      body: payload,
    })
  },

  updateDamageStatus(
    organizationId: string,
    damageId: string,
    payload: UpdateDamageStatusPayload,
  ): Promise<unknown> {
    return $fetch(`${damagesBasePath(organizationId)}/${assertBigIntId(damageId, 'Schadens-ID')}/status`, {
      ...mutationOptions(),
      method: 'PATCH',
      body: payload,
    })
  },

  async undoDamage(
    organizationId: string,
    damageId: string,
    payload: { expectedRevision: number; previousMaterialStatus: string | null },
  ): Promise<void> {
    await $fetch(`${damagesBasePath(organizationId)}/${assertBigIntId(damageId, 'Schadens-ID')}/undo`, {
      ...mutationOptions(),
      method: 'POST',
      body: payload,
    })
  },

  async archiveDamage(organizationId: string, damageId: string, revision: number): Promise<void> {
    await $fetch(`${damagesBasePath(organizationId)}/${assertBigIntId(damageId, 'Schadens-ID')}`, {
      ...mutationOptions(),
      method: 'DELETE',
      query: { revision },
    })
  },
}
