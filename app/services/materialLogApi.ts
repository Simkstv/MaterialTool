import {
  materialLogEntryPath,
  materialLogRevisionQuery,
  materialLogsPath,
  normalizeMaterialLogCreatePayload,
  normalizeMaterialLogFlagsPayload,
  normalizeMaterialLogUpdatePayload,
  type MaterialLogCreatePayload,
  type MaterialLogFlagsPayload,
  type MaterialLogUpdatePayload,
} from '@/lib/materialLogEntries'
import { realtimeClientHeaders } from '@/lib/realtimeEvents'

const readOptions = { credentials: 'same-origin', cache: 'no-store', retry: 0, timeout: 15_000 } as const
const writeOptions = { credentials: 'same-origin', cache: 'no-store', retry: 0, timeout: 15_000 } as const
function mutationOptions() {
  return { ...writeOptions, headers: realtimeClientHeaders() }
}

/** Organization- and material-scoped manual logbook API client. */
export const materialLogApi = {
  async getPage(
    organizationId: string,
    materialId: number,
    beforeId: string | null,
    signal?: AbortSignal,
  ): Promise<unknown> {
    return await $fetch(materialLogsPath(organizationId, materialId), {
      ...readOptions,
      signal,
      query: beforeId ? { beforeId } : undefined,
    })
  },

  async create(
    organizationId: string,
    materialId: number,
    payload: MaterialLogCreatePayload,
  ): Promise<unknown> {
    return await $fetch(materialLogsPath(organizationId, materialId), {
      ...mutationOptions(),
      method: 'POST',
      body: normalizeMaterialLogCreatePayload(payload),
    })
  },

  async update(
    organizationId: string,
    materialId: number,
    entryId: string,
    revision: number,
    payload: MaterialLogUpdatePayload,
  ): Promise<unknown> {
    return await $fetch(materialLogEntryPath(organizationId, materialId, entryId), {
      ...mutationOptions(),
      method: 'PUT',
      query: materialLogRevisionQuery(revision),
      body: normalizeMaterialLogUpdatePayload(payload),
    })
  },

  async updateFlags(
    organizationId: string,
    materialId: number,
    entryId: string,
    revision: number,
    payload: MaterialLogFlagsPayload,
  ): Promise<unknown> {
    return await $fetch(`${materialLogEntryPath(organizationId, materialId, entryId)}/flags`, {
      ...mutationOptions(),
      method: 'PATCH',
      query: materialLogRevisionQuery(revision),
      body: normalizeMaterialLogFlagsPayload(payload),
    })
  },

  async remove(
    organizationId: string,
    materialId: number,
    entryId: string,
    revision: number,
  ): Promise<void> {
    await $fetch(materialLogEntryPath(organizationId, materialId, entryId), {
      ...mutationOptions(),
      method: 'DELETE',
      query: materialLogRevisionQuery(revision),
    })
  },
}
