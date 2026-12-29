import type {
  CreateMaterialRequestDto,
  MaterialDto,
  UpdateMaterialRequestDto,
} from '@/types/dto'

import { materialListPath } from '@/lib/materialRead'

/** Read endpoint is live; write endpoints still require backend implementation. */
export const materialApi = {
  async getAll(organizationId: string, signal?: AbortSignal): Promise<MaterialDto[]> {
    return await $fetch<MaterialDto[]>(materialListPath(organizationId), {
      signal, credentials: 'same-origin', cache: 'no-store', retry: 0, timeout: 15_000,
    })
  },

  async create(
    _organizationId: number,
    _payload: CreateMaterialRequestDto,
  ): Promise<MaterialDto> {
    // TODO(backend):
    // return await $fetch<MaterialDto>(`/api/organizations/${_organizationId}/materials`, {
    //   method: 'POST',
    //   body: _payload,
    // })
    throw new Error('materialApi.create ist noch nicht mit dem Backend verbunden.')
  },

  async update(
    _organizationId: number,
    _materialId: number,
    _payload: UpdateMaterialRequestDto,
  ): Promise<MaterialDto> {
    // TODO(backend):
    // return await $fetch<MaterialDto>(`/api/organizations/${_organizationId}/materials/${_materialId}`, {
    //   method: 'PATCH',
    //   body: _payload,
    // })
    throw new Error('materialApi.update ist noch nicht mit dem Backend verbunden.')
  },

  async remove(
    _organizationId: number,
    _materialId: number,
  ): Promise<void> {
    // TODO(backend):
    // await $fetch(`/api/organizations/${_organizationId}/materials/${_materialId}`, {
    //   method: 'DELETE',
    // })
    throw new Error('materialApi.remove ist noch nicht mit dem Backend verbunden.')
  },
}
