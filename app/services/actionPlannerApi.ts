import {
  actionPlannerBasePath,
  assertUnsignedBigIntId,
  isIsoDate,
  plannerAttachmentDownloadUrl,
  validatePlannerBlockMove,
  validatePlannerBlockWrite,
  type PlannerAttachmentLinkPayload,
  type PlannerAttachmentUploadPayload,
  type PlannerBlockMovePayload,
  type PlannerBlockWritePayload,
} from '@/lib/actionPlannerModel'
import { realtimeClientHeaders } from '@/lib/realtimeEvents'

const options = {
  credentials: 'same-origin',
  cache: 'no-store',
  retry: 0,
  timeout: 30_000,
} as const

function mutationOptions() {
  return { ...options, headers: realtimeClientHeaders() }
}

export interface PlannerAvailabilityQuery {
  startDate?: string
  endDate?: string
  excludeBlockId?: string
}

export const actionPlannerApi = {
  getPlanner(organizationId: string, actionId: string, signal?: AbortSignal): Promise<unknown> {
    return $fetch(actionPlannerBasePath(organizationId, actionId), { ...options, signal })
  },

  /** `null` entfernt die Angabe von Hand, dann zählen wieder die Blöcke. */
  async setDayState(organizationId: string, actionId: string, date: string, isDone: boolean | null): Promise<void> {
    if (!isIsoDate(date)) throw new Error('Ungültiger Lagertag.')
    await $fetch(`${actionPlannerBasePath(organizationId, actionId)}/days/${date}`, {
      ...mutationOptions(),
      method: 'PUT',
      body: { isDone },
    })
  },

  createBlock(
    organizationId: string,
    actionId: string,
    payload: PlannerBlockWritePayload,
  ): Promise<unknown> {
    const body = validatePlannerBlockWrite(payload, { requireRevision: false })
    return $fetch(`${actionPlannerBasePath(organizationId, actionId)}/blocks`, {
      ...mutationOptions(),
      method: 'POST',
      body,
    })
  },

  updateBlock(
    organizationId: string,
    actionId: string,
    blockId: string,
    payload: PlannerBlockWritePayload,
  ): Promise<unknown> {
    const safeBlockId = assertUnsignedBigIntId(blockId, 'Planerblock-ID')
    const body = validatePlannerBlockWrite(payload, { requireRevision: true })
    return $fetch(`${actionPlannerBasePath(organizationId, actionId)}/blocks/${safeBlockId}`, {
      ...mutationOptions(),
      method: 'PUT',
      body,
    })
  },

  moveBlock(
    organizationId: string,
    actionId: string,
    blockId: string,
    payload: PlannerBlockMovePayload,
  ): Promise<unknown> {
    const safeBlockId = assertUnsignedBigIntId(blockId, 'Planerblock-ID')
    const body = validatePlannerBlockMove(payload)
    return $fetch(`${actionPlannerBasePath(organizationId, actionId)}/blocks/${safeBlockId}/move`, {
      ...mutationOptions(),
      method: 'PATCH',
      body,
    })
  },

  archiveBlock(
    organizationId: string,
    actionId: string,
    blockId: string,
    revision: number,
  ): Promise<unknown> {
    const safeBlockId = assertUnsignedBigIntId(blockId, 'Planerblock-ID')
    if (!Number.isInteger(revision) || revision < 1 || revision > 4294967295) {
      throw new Error('Eine gültige Block-Version (Revision) ist erforderlich.')
    }
    return $fetch(`${actionPlannerBasePath(organizationId, actionId)}/blocks/${safeBlockId}`, {
      ...mutationOptions(),
      method: 'DELETE',
      query: { revision },
    })
  },

  restoreBlock(
    organizationId: string,
    actionId: string,
    blockId: string,
    revision: number,
  ): Promise<unknown> {
    const safeBlockId = assertUnsignedBigIntId(blockId, 'Planerblock-ID')
    if (!Number.isInteger(revision) || revision < 1 || revision > 4294967295) {
      throw new Error('Eine gültige Block-Version (Revision) ist erforderlich.')
    }
    return $fetch(`${actionPlannerBasePath(organizationId, actionId)}/blocks/${safeBlockId}/restore`, {
      ...mutationOptions(),
      method: 'POST',
      body: { revision },
    })
  },

  uploadAttachment(
    organizationId: string,
    actionId: string,
    blockId: string,
    payload: PlannerAttachmentUploadPayload,
  ): Promise<unknown> {
    const safeBlockId = assertUnsignedBigIntId(blockId, 'Planerblock-ID')
    return $fetch(`${actionPlannerBasePath(organizationId, actionId)}/blocks/${safeBlockId}/attachments`, {
      ...mutationOptions(),
      method: 'POST',
      body: payload,
      timeout: 60_000,
    })
  },

  createLinkAttachment(
    organizationId: string,
    actionId: string,
    blockId: string,
    payload: PlannerAttachmentLinkPayload,
  ): Promise<unknown> {
    const safeBlockId = assertUnsignedBigIntId(blockId, 'Planerblock-ID')
    return $fetch(`${actionPlannerBasePath(organizationId, actionId)}/blocks/${safeBlockId}/attachments/links`, {
      ...mutationOptions(),
      method: 'POST',
      body: payload,
    })
  },

  archiveAttachment(
    organizationId: string,
    actionId: string,
    blockId: string,
    attachmentId: string,
    revision: number,
  ): Promise<unknown> {
    const safeBlockId = assertUnsignedBigIntId(blockId, 'Planerblock-ID')
    const safeAttachmentId = assertUnsignedBigIntId(attachmentId, 'Anhang-ID')
    if (!Number.isInteger(revision) || revision < 1 || revision > 4294967295) {
      throw new Error('Eine gültige Anhang-Version (Revision) ist erforderlich.')
    }
    return $fetch(
      `${actionPlannerBasePath(organizationId, actionId)}/blocks/${safeBlockId}/attachments/${safeAttachmentId}`,
      {
        ...mutationOptions(),
        method: 'DELETE',
        query: { revision },
      },
    )
  },

  attachmentDownloadUrl: plannerAttachmentDownloadUrl,

  getPeople(organizationId: string, actionId: string, signal?: AbortSignal): Promise<unknown> {
    return $fetch(`${actionPlannerBasePath(organizationId, actionId)}/people`, {
      ...options,
      signal,
    })
  },

  getAvailability(
    organizationId: string,
    actionId: string,
    query?: PlannerAvailabilityQuery,
    signal?: AbortSignal,
  ): Promise<unknown> {
    const params: Record<string, string> = {}
    if (query?.startDate) params.startDate = query.startDate
    if (query?.endDate) params.endDate = query.endDate
    if (query?.excludeBlockId) {
      params.excludeBlockId = assertUnsignedBigIntId(query.excludeBlockId, 'Planerblock-ID')
    }
    return $fetch(`${actionPlannerBasePath(organizationId, actionId)}/availability`, {
      ...options,
      signal,
      query: Object.keys(params).length > 0 ? params : undefined,
    })
  },
}
