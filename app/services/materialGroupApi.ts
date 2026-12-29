import { materialGroupsPath, type MaterialGroupWritePayload } from '@/lib/materialGroups'

const options = { credentials: 'same-origin', cache: 'no-store', retry: 0, timeout: 30_000 } as const
export const materialGroupApi = {
  getAll(organizationId: string, signal: AbortSignal): Promise<unknown> {
    return $fetch(materialGroupsPath(organizationId), { ...options, signal })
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
