import type { MaterialDto } from '@/types/dto'
import { materialListPath } from '@/lib/materialRead'
import { materialRevisionQuery, type MaterialWritePayload } from '@/lib/materialWrite'
import type { MaterialPresetWritePayload } from '@/lib/materialPreset'
import { realtimeClientHeaders } from '@/lib/realtimeEvents'

const writeOptions = { credentials: 'same-origin', cache: 'no-store', retry: 0, timeout: 15_000 } as const
function mutationOptions() {
  return { ...writeOptions, headers: realtimeClientHeaders() }
}

/** Organization-scoped material inventory. */
export const materialApi = {
  async getAll(organizationId: string, signal?: AbortSignal): Promise<MaterialDto[]> {
    return await $fetch<MaterialDto[]>(materialListPath(organizationId), {
      signal, credentials: 'same-origin', cache: 'no-store', retry: 0, timeout: 15_000,
    })
  },

  async getHistory(organizationId: string, materialId: number, beforeId: string | null, signal?: AbortSignal): Promise<unknown> {
    if (!Number.isInteger(materialId) || materialId < 1 || materialId > 4294967295) throw new Error('Ungültige Material-ID.')
    return await $fetch(`${materialListPath(organizationId)}/${materialId}/history`, {
      signal, credentials: 'same-origin', cache: 'no-store', retry: 0, timeout: 15_000,
      query: beforeId ? { beforeId } : undefined,
    })
  },

  async create(organizationId: string, payload: MaterialWritePayload): Promise<{ id: number }> {
    return await $fetch<{ id: number }>(materialListPath(organizationId), {
      ...mutationOptions(), method: 'POST', body: payload,
    })
  },
  async createFromPreset(organizationId: string, payload: MaterialPresetWritePayload): Promise<{ ids: number[] }> {
    return await $fetch<{ ids: number[] }>(`${materialListPath(organizationId)}/from-preset`, {
      ...mutationOptions(), method: 'POST', body: payload, timeout: 60_000,
    })
  },
  async update(organizationId: string, materialId: number, revision: number, payload: MaterialWritePayload): Promise<void> {
    await $fetch(`${materialListPath(organizationId)}/${materialId}`, {
      ...mutationOptions(), method: 'PUT', query: materialRevisionQuery(revision), body: payload,
    })
  },
  async remove(organizationId: string, materialId: number, revision: number): Promise<void> {
    await $fetch(`${materialListPath(organizationId)}/${materialId}`, {
      ...mutationOptions(), method: 'DELETE', query: materialRevisionQuery(revision),
    })
  },
}
