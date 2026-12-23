import type {
  CreateMaterialRequestDto,
  MaterialDto,
  UpdateMaterialRequestDto,
} from '@/types/dto'

/**
 * Vorbereiteter API-Service für Materialien.
 * Bewusst noch nicht in UI-Komponenten eingebunden und noch nicht mit dem Backend verbunden.
 *
 * Sobald das Backend angebunden werden soll, können hier die auskommentierten
 * `$fetch`-Aufrufe gegen `MaterialController.cs` aktiviert werden.
 */
export const materialApi = {
  async getAll(_organizationId: number): Promise<MaterialDto[]> {
    // TODO(backend):
    // return await $fetch<MaterialDto[]>(`/api/organizations/${_organizationId}/materials`)
    throw new Error('materialApi.getAll ist noch nicht mit dem Backend verbunden.')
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
