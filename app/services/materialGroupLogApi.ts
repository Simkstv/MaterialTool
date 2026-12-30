import { materialGroupLogsPath } from '@/lib/materialGroupLogEntries'
import type {
  MaterialLogCreatePayload,
  MaterialLogFlagsPayload,
  MaterialLogPhotoUploadPayload,
  MaterialLogUpdatePayload,
} from '@/lib/materialLogEntries'
import { realtimeClientHeaders } from '@/lib/realtimeEvents'

const options = {
  credentials: 'same-origin' as const,
  cache: 'no-store' as const,
  retry: 0,
  timeout: 30_000,
}

function mutationOptions() {
  return { ...options, headers: realtimeClientHeaders() }
}

export const materialGroupLogApi = {
  getFeed: (organizationId: string, groupId: number, signal?: AbortSignal) =>
    $fetch(materialGroupLogsPath(organizationId, groupId), { ...options, signal }),

  create: (organizationId: string, groupId: number, payload: MaterialLogCreatePayload) =>
    $fetch(materialGroupLogsPath(organizationId, groupId), {
      ...mutationOptions(),
      method: 'POST',
      body: payload,
    }),

  uploadPhoto: (organizationId: string, groupId: number, entryId: string, photo: MaterialLogPhotoUploadPayload) =>
    $fetch(`${materialGroupLogsPath(organizationId, groupId)}/${encodeURIComponent(entryId)}/photo`, {
      ...mutationOptions(),
      method: 'POST',
      body: photo,
    }),

  update: (organizationId: string, groupId: number, entryId: string, revision: number, payload: MaterialLogUpdatePayload) =>
    $fetch(`${materialGroupLogsPath(organizationId, groupId)}/${encodeURIComponent(entryId)}`, {
      ...mutationOptions(),
      method: 'PUT',
      query: { revision },
      body: payload,
    }),

  updateFlags: (organizationId: string, groupId: number, entryId: string, revision: number, payload: MaterialLogFlagsPayload) =>
    $fetch(`${materialGroupLogsPath(organizationId, groupId)}/${encodeURIComponent(entryId)}/flags`, {
      ...mutationOptions(),
      method: 'PATCH',
      query: { revision },
      body: payload,
    }),

  remove: (organizationId: string, groupId: number, entryId: string, revision: number) =>
    $fetch(`${materialGroupLogsPath(organizationId, groupId)}/${encodeURIComponent(entryId)}`, {
      ...mutationOptions(),
      method: 'DELETE',
      query: { revision },
    }),
}
