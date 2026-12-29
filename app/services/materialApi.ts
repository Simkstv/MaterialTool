import type { MaterialDto } from '@/types/dto'
import { materialListPath } from '@/lib/materialRead'
import type { MaterialWritePayload } from '@/lib/materialWrite'

const writeOptions = { credentials: 'same-origin', cache: 'no-store', retry: 0, timeout: 15_000 } as const

/** Organization-scoped material inventory. */
export const materialApi = {
  async getAll(organizationId: string, signal?: AbortSignal): Promise<MaterialDto[]> {
    return await $fetch<MaterialDto[]>(materialListPath(organizationId), {
      signal, credentials: 'same-origin', cache: 'no-store', retry: 0, timeout: 15_000,
    })
  },

  async create(organizationId: string, payload: MaterialWritePayload): Promise<{ id: number }> {
    return await $fetch<{ id: number }>(materialListPath(organizationId), {
      ...writeOptions, method: 'POST', body: payload,
    })
  },
  async update(organizationId: string, materialId: number, payload: MaterialWritePayload): Promise<void> {
    await $fetch(`${materialListPath(organizationId)}/${materialId}`, {
      ...writeOptions, method: 'PUT', body: payload,
    })
  },
  async remove(organizationId: string, materialId: number): Promise<void> {
    await $fetch(`${materialListPath(organizationId)}/${materialId}`, {
      ...writeOptions, method: 'DELETE',
    })
  },
}
