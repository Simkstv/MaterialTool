import {
  materialPresetsPath,
  type MaterialPresetCatalogWritePayload,
} from '@/lib/materialPresetCatalog'
import { materialRevisionQuery } from '@/lib/materialWrite'
import { realtimeClientHeaders } from '@/lib/realtimeEvents'

const options = { credentials: 'same-origin', cache: 'no-store', retry: 0, timeout: 15_000 } as const
function mutationOptions() {
  return { ...options, headers: realtimeClientHeaders() }
}

function requirePresetId(presetId: number): number {
  if (!Number.isInteger(presetId) || presetId < 1 || presetId > 4294967295) {
    throw new Error('Ungültige Vorlagen-ID.')
  }
  return presetId
}

/** Organization-scoped material set presets. */
export const materialPresetApi = {
  getAll(organizationId: string, signal?: AbortSignal): Promise<unknown> {
    return $fetch(materialPresetsPath(organizationId), { ...options, signal })
  },
  create(organizationId: string, payload: MaterialPresetCatalogWritePayload): Promise<{ id: number }> {
    return $fetch<{ id: number }>(materialPresetsPath(organizationId), {
      ...mutationOptions(), method: 'POST', body: payload,
    })
  },
  async update(
    organizationId: string,
    presetId: number,
    payload: MaterialPresetCatalogWritePayload,
  ): Promise<void> {
    await $fetch(`${materialPresetsPath(organizationId)}/${requirePresetId(presetId)}`, {
      ...mutationOptions(), method: 'PUT', body: payload,
    })
  },
  async archive(organizationId: string, presetId: number, revision: number): Promise<void> {
    await $fetch(`${materialPresetsPath(organizationId)}/${requirePresetId(presetId)}`, {
      ...mutationOptions(), method: 'DELETE', query: materialRevisionQuery(revision),
    })
  },
}
