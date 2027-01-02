import {
  actionAttachmentPath,
  actionDetailPath,
  actionsBasePath,
  mapActionAttachmentMeta,
  mapActionDetail,
  mapActionJoinCode,
  mapActionMaterialItem,
  mapActionNote,
  mapActionTask,
  mapActionWorkgroup,
  type ActionAttachmentLinkCreatePayload,
  type ActionAttachmentMetaApiDto,
  type ActionAttachmentUploadPayload,
  type ActionDetailApiDto,
  type ActionJoinCodeApiDto,
  type ActionMaterialItemApiDto,
  type ActionMaterialItemWritePayload,
  type ActionNoteApiDto,
  type ActionNoteWritePayload,
  type ActionTaskApiDto,
  type ActionTaskWritePayload,
  type ActionWorkgroupApiDto,
  type ActionWorkgroupWritePayload,
  type ActionWritePayload,
} from '@/lib/actionsApiModel'
import { realtimeClientHeaders } from '@/lib/realtimeEvents'
import { assertUnsignedBigIntId } from '@/lib/actionPlannerModel'

const options = {
  credentials: 'same-origin',
  cache: 'no-store',
  retry: 0,
  timeout: 30_000,
} as const

function mutationOptions() {
  return { ...options, headers: realtimeClientHeaders() }
}

export const actionApi = {
  getAll(organizationId: string, signal?: AbortSignal): Promise<unknown> {
    return $fetch(actionsBasePath(organizationId), { ...options, signal })
  },

  getById(organizationId: string, actionId: string, signal?: AbortSignal): Promise<unknown> {
    return $fetch(actionDetailPath(organizationId, actionId), { ...options, signal })
  },

  async create(organizationId: string, payload: ActionWritePayload): Promise<ActionDetailApiDto> {
    const raw = await $fetch(actionsBasePath(organizationId), { ...mutationOptions(), method: 'POST', body: payload })
    return mapActionDetail(raw, organizationId)
  },

  async update(organizationId: string, actionId: string, payload: ActionWritePayload): Promise<ActionDetailApiDto> {
    const raw = await $fetch(actionDetailPath(organizationId, actionId), { ...mutationOptions(), method: 'PUT', body: payload })
    return mapActionDetail(raw, organizationId, actionId)
  },

  async archive(organizationId: string, actionId: string, revision: number): Promise<void> {
    await $fetch(actionDetailPath(organizationId, actionId), {
      ...mutationOptions(),
      method: 'DELETE',
      query: { revision },
    })
  },

  async getJoinCode(organizationId: string, actionId: string): Promise<ActionJoinCodeApiDto> {
    return mapActionJoinCode(await $fetch(`${actionDetailPath(organizationId, actionId)}/join-code`, options))
  },

  async renewJoinCode(organizationId: string, actionId: string): Promise<ActionJoinCodeApiDto> {
    const raw = await $fetch(`${actionDetailPath(organizationId, actionId)}/join-code`, { ...mutationOptions(), method: 'POST' })
    return mapActionJoinCode(raw)
  },

  async disableJoinCode(organizationId: string, actionId: string): Promise<void> {
    await $fetch(`${actionDetailPath(organizationId, actionId)}/join-code`, { ...mutationOptions(), method: 'DELETE' })
  },

  async join(organizationId: string, actionId: string, code: string): Promise<void> {
    await $fetch(`${actionDetailPath(organizationId, actionId)}/join`, { ...mutationOptions(), method: 'POST', body: { code } })
  },

  async requestJoin(organizationId: string, actionId: string): Promise<void> {
    await $fetch(`${actionDetailPath(organizationId, actionId)}/join-request`, { ...mutationOptions(), method: 'POST' })
  },

  async withdrawJoinRequest(organizationId: string, actionId: string): Promise<void> {
    await $fetch(`${actionDetailPath(organizationId, actionId)}/join-request`, { ...mutationOptions(), method: 'DELETE' })
  },

  /** `workgroupId: null` nimmt die Person ohne AK auf */
  async acceptJoinRequest(organizationId: string, actionId: string, personId: string, workgroupId: string | null): Promise<void> {
    await $fetch(`${actionDetailPath(organizationId, actionId)}/join-requests/${personId}/accept`, { ...mutationOptions(), method: 'POST', body: { workgroupId } })
  },

  async declineJoinRequest(organizationId: string, actionId: string, personId: string): Promise<void> {
    await $fetch(`${actionDetailPath(organizationId, actionId)}/join-requests/${personId}`, { ...mutationOptions(), method: 'DELETE' })
  },

  async setPerson(organizationId: string, actionId: string, personId: string, lead: boolean): Promise<void> {
    await $fetch(`${actionDetailPath(organizationId, actionId)}/people/${personId}`, { ...mutationOptions(), method: 'PUT', body: { lead } })
  },

  async removePerson(organizationId: string, actionId: string, personId: string): Promise<void> {
    await $fetch(`${actionDetailPath(organizationId, actionId)}/people/${personId}`, { ...mutationOptions(), method: 'DELETE' })
  },

  async createWorkgroup(
    organizationId: string,
    actionId: string,
    payload: ActionWorkgroupWritePayload,
  ): Promise<ActionWorkgroupApiDto> {
    const raw = await $fetch(`${actionDetailPath(organizationId, actionId)}/workgroups`, {
      ...mutationOptions(),
      method: 'POST',
      body: payload,
    })
    return mapActionWorkgroup(raw, organizationId, actionId)
  },

  async updateWorkgroup(
    organizationId: string,
    actionId: string,
    workgroupId: string,
    payload: ActionWorkgroupWritePayload,
  ): Promise<ActionWorkgroupApiDto> {
    const raw = await $fetch(`${actionDetailPath(organizationId, actionId)}/workgroups/${workgroupId}`, {
      ...mutationOptions(),
      method: 'PUT',
      body: payload,
    })
    return mapActionWorkgroup(raw, organizationId, actionId)
  },

  async replaceWorkgroupMembers(
    organizationId: string,
    actionId: string,
    workgroupId: string,
    memberIds: string[],
    revision: number,
  ): Promise<ActionWorkgroupApiDto> {
    const raw = await $fetch(`${actionDetailPath(organizationId, actionId)}/workgroups/${workgroupId}/members`, {
      ...mutationOptions(),
      method: 'PUT',
      body: { memberIds, revision },
    })
    return mapActionWorkgroup(raw, organizationId, actionId)
  },

  async archiveWorkgroup(
    organizationId: string,
    actionId: string,
    workgroupId: string,
    revision: number,
  ): Promise<void> {
    await $fetch(`${actionDetailPath(organizationId, actionId)}/workgroups/${workgroupId}`, {
      ...mutationOptions(),
      method: 'DELETE',
      query: { revision },
    })
  },

  async createTask(
    organizationId: string,
    actionId: string,
    payload: ActionTaskWritePayload,
  ): Promise<ActionTaskApiDto> {
    const raw = await $fetch(`${actionDetailPath(organizationId, actionId)}/tasks`, {
      ...mutationOptions(),
      method: 'POST',
      body: payload,
    })
    return mapActionTask(raw, organizationId, actionId)
  },

  async updateTask(
    organizationId: string,
    actionId: string,
    taskId: string,
    payload: ActionTaskWritePayload,
  ): Promise<ActionTaskApiDto> {
    const raw = await $fetch(`${actionDetailPath(organizationId, actionId)}/tasks/${taskId}`, {
      ...mutationOptions(),
      method: 'PUT',
      body: payload,
    })
    return mapActionTask(raw, organizationId, actionId)
  },

  async archiveTask(
    organizationId: string,
    actionId: string,
    taskId: string,
    revision: number,
  ): Promise<void> {
    await $fetch(`${actionDetailPath(organizationId, actionId)}/tasks/${taskId}`, {
      ...mutationOptions(),
      method: 'DELETE',
      query: { revision },
    })
  },

  /** Nur für automatische Aufgaben; bei `null` entscheidet das System wieder selbst */
  async setAutoTaskStatus(
    organizationId: string,
    actionId: string,
    taskKey: string,
    status: 'done' | 'open' | 'not_needed' | null,
  ): Promise<void> {
    await $fetch(`${actionDetailPath(organizationId, actionId)}/auto-tasks/${taskKey}`, {
      ...mutationOptions(),
      method: 'PUT',
      body: { status },
    })
  },

  async createNote(
    organizationId: string,
    actionId: string,
    payload: ActionNoteWritePayload,
  ): Promise<ActionNoteApiDto> {
    const raw = await $fetch(`${actionDetailPath(organizationId, actionId)}/notes`, {
      ...mutationOptions(),
      method: 'POST',
      body: payload,
    })
    return mapActionNote(raw, organizationId, actionId)
  },

  async updateNote(
    organizationId: string,
    actionId: string,
    noteId: string,
    payload: ActionNoteWritePayload,
  ): Promise<ActionNoteApiDto> {
    const raw = await $fetch(`${actionDetailPath(organizationId, actionId)}/notes/${noteId}`, {
      ...mutationOptions(),
      method: 'PUT',
      body: payload,
    })
    return mapActionNote(raw, organizationId, actionId)
  },

  async archiveNote(
    organizationId: string,
    actionId: string,
    noteId: string,
    revision: number,
  ): Promise<void> {
    await $fetch(`${actionDetailPath(organizationId, actionId)}/notes/${noteId}`, {
      ...mutationOptions(),
      method: 'DELETE',
      query: { revision },
    })
  },

  async getBlockAttachments(organizationId: string, actionId: string, blockId: string): Promise<ActionAttachmentMetaApiDto[]> {
    const raw = await $fetch(`${actionDetailPath(organizationId, actionId)}/attachments`, {
      ...options,
      query: { blockId: assertUnsignedBigIntId(blockId, 'Planerblock-ID') },
    })
    if (!Array.isArray(raw)) throw new Error('Ungültige Anhangsdaten.')
    return raw.map(item => mapActionAttachmentMeta(item, organizationId, actionId))
  },

  async uploadAttachment(
    organizationId: string,
    actionId: string,
    payload: ActionAttachmentUploadPayload,
    blockId?: string,
  ): Promise<ActionAttachmentMetaApiDto> {
    const raw = await $fetch(`${actionDetailPath(organizationId, actionId)}/attachments`, {
      ...mutationOptions(),
      method: 'POST',
      body: payload,
      query: blockId ? { blockId: assertUnsignedBigIntId(blockId, 'Planerblock-ID') } : undefined,
      timeout: 60_000,
    })
    return mapActionAttachmentMeta(raw, organizationId, actionId)
  },

  async createLinkAttachment(
    organizationId: string,
    actionId: string,
    payload: ActionAttachmentLinkCreatePayload,
  ): Promise<ActionAttachmentMetaApiDto> {
    const raw = await $fetch(`${actionDetailPath(organizationId, actionId)}/attachments/links`, {
      ...mutationOptions(),
      method: 'POST',
      body: payload,
    })
    return mapActionAttachmentMeta(raw, organizationId, actionId)
  },

  attachmentDownloadUrl(organizationId: string, actionId: string, attachmentId: string, blockId?: string): string {
    const path = actionAttachmentPath(organizationId, actionId, attachmentId)
    return blockId ? `${path}?blockId=${assertUnsignedBigIntId(blockId, 'Planerblock-ID')}` : path
  },

  async archiveAttachment(
    organizationId: string,
    actionId: string,
    attachmentId: string,
    revision: number,
    blockId?: string,
  ): Promise<void> {
    await $fetch(actionAttachmentPath(organizationId, actionId, attachmentId), {
      ...mutationOptions(),
      method: 'DELETE',
      query: { revision, ...(blockId ? { blockId: assertUnsignedBigIntId(blockId, 'Planerblock-ID') } : {}) },
    })
  },

  async createMaterialItem(
    organizationId: string,
    actionId: string,
    payload: ActionMaterialItemWritePayload,
  ): Promise<ActionMaterialItemApiDto> {
    const raw = await $fetch(`${actionDetailPath(organizationId, actionId)}/materials`, {
      ...mutationOptions(),
      method: 'POST',
      body: payload,
    })
    return mapActionMaterialItem(raw, organizationId, actionId)
  },

  async updateMaterialItem(
    organizationId: string,
    actionId: string,
    itemId: string,
    payload: ActionMaterialItemWritePayload,
  ): Promise<ActionMaterialItemApiDto> {
    const raw = await $fetch(`${actionDetailPath(organizationId, actionId)}/materials/${itemId}`, {
      ...mutationOptions(),
      method: 'PUT',
      body: payload,
    })
    return mapActionMaterialItem(raw, organizationId, actionId)
  },

  async archiveMaterialItem(
    organizationId: string,
    actionId: string,
    itemId: string,
    revision: number,
  ): Promise<void> {
    await $fetch(`${actionDetailPath(organizationId, actionId)}/materials/${itemId}`, {
      ...mutationOptions(),
      method: 'DELETE',
      query: { revision },
    })
  },
}
