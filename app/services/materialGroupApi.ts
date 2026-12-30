import { materialGroupsPath, type MaterialGroupWritePayload } from '@/lib/materialGroups'

const options = { credentials: 'same-origin', cache: 'no-store', retry: 0, timeout: 30_000 } as const
export const materialGroupApi = {
  getAll(organizationId: string, signal: AbortSignal): Promise<unknown> {
    return $fetch(materialGroupsPath(organizationId), { ...options, signal })
  },
  getHistory(organizationId: string, groupId: number, beforeId: string | null, signal?: AbortSignal): Promise<unknown> {
    if (!Number.isInteger(groupId) || groupId < 1 || groupId > 4294967295) throw new Error('Ungültige Gruppen-ID.')
    return $fetch(`${materialGroupsPath(organizationId)}/${groupId}/history`, {
      ...options, signal, query: beforeId ? { beforeId } : undefined,
    })
  },
  create(organizationId: string, payload: MaterialGroupWritePayload): Promise<{ id: number }> {
    return $fetch<{ id: number }>(materialGroupsPath(organizationId), { ...options, method: 'POST', body: payload })
  },
  async update(organizationId: string, groupId: number, payload: MaterialGroupWritePayload): Promise<void> {
    await $fetch(`${materialGroupsPath(organizationId)}/${groupId}`, { ...options, method: 'PUT', body: payload })
  },
  async archive(organizationId: string, groupId: number, revision: number): Promise<void> {
    await $fetch(`${materialGroupsPath(organizationId)}/${groupId}`, { ...options, method: 'DELETE', query: { revision } })
  },
}
