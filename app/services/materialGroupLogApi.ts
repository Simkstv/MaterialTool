import { materialGroupLogsPath } from '@/lib/materialGroupLogEntries'
import type {
  MaterialLogCreatePayload,
  MaterialLogFlagsPayload,
  MaterialLogUpdatePayload,
} from '@/lib/materialLogEntries'

const options = {
  credentials: 'same-origin' as const,
  cache: 'no-store' as const,
  retry: 0,
  timeout: 30_000,
}

export const materialGroupLogApi = {
  getFeed: (organizationId: string, groupId: number, signal?: AbortSignal) =>
    $fetch(materialGroupLogsPath(organizationId, groupId), { ...options, signal }),

  create: (organizationId: string, groupId: number, payload: MaterialLogCreatePayload) =>
    $fetch(materialGroupLogsPath(organizationId, groupId), {
      ...options,
      method: 'POST',
      body: payload,
    }),

  update: (organizationId: string, groupId: number, entryId: string, revision: number, payload: MaterialLogUpdatePayload) =>
    $fetch(`${materialGroupLogsPath(organizationId, groupId)}/${encodeURIComponent(entryId)}`, {
      ...options,
      method: 'PUT',
      query: { revision },
      body: payload,
    }),

  updateFlags: (organizationId: string, groupId: number, entryId: string, revision: number, payload: MaterialLogFlagsPayload) =>
    $fetch(`${materialGroupLogsPath(organizationId, groupId)}/${encodeURIComponent(entryId)}/flags`, {
      ...options,
      method: 'PATCH',
      query: { revision },
      body: payload,
    }),

  remove: (organizationId: string, groupId: number, entryId: string, revision: number) =>
    $fetch(`${materialGroupLogsPath(organizationId, groupId)}/${encodeURIComponent(entryId)}`, {
      ...options,
      method: 'DELETE',
      query: { revision },
    }),
}
