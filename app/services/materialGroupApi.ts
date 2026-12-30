import { materialGroupsPath, type MaterialGroupWritePayload } from '@/lib/materialGroups'
import { materialGroupBookingsPath } from '@/lib/materialGroupBookings'
import { realtimeClientHeaders } from '@/lib/realtimeEvents'

const options = { credentials: 'same-origin', cache: 'no-store', retry: 0, timeout: 30_000 } as const
function mutationOptions() {
  return { ...options, headers: realtimeClientHeaders() }
}
export const materialGroupApi = {
  getAll(organizationId: string, signal: AbortSignal): Promise<unknown> {
    return $fetch(materialGroupsPath(organizationId), { ...options, signal })
  },
  getBookings(
    organizationId: string,
    groupId: number,
    signal?: AbortSignal,
    range?: { from?: string; to?: string },
  ): Promise<unknown> {
    const query = range?.from || range?.to
      ? { ...(range.from ? { from: range.from } : {}), ...(range.to ? { to: range.to } : {}) }
      : undefined
    return $fetch(materialGroupBookingsPath(organizationId, groupId), { ...options, signal, query })
  },
  getHistory(organizationId: string, groupId: number, beforeId: string | null, signal?: AbortSignal): Promise<unknown> {
    if (!Number.isInteger(groupId) || groupId < 1 || groupId > 4294967295) throw new Error('Ungültige Gruppen-ID.')
    return $fetch(`${materialGroupsPath(organizationId)}/${groupId}/history`, {
      ...options, signal, query: beforeId ? { beforeId } : undefined,
    })
  },
  create(organizationId: string, payload: MaterialGroupWritePayload): Promise<{ id: number }> {
    return $fetch<{ id: number }>(materialGroupsPath(organizationId), { ...mutationOptions(), method: 'POST', body: payload })
  },
  async update(organizationId: string, groupId: number, payload: MaterialGroupWritePayload): Promise<void> {
    await $fetch(`${materialGroupsPath(organizationId)}/${groupId}`, { ...mutationOptions(), method: 'PUT', body: payload })
  },
  async archive(organizationId: string, groupId: number, revision: number): Promise<void> {
    await $fetch(`${materialGroupsPath(organizationId)}/${groupId}`, { ...mutationOptions(), method: 'DELETE', query: { revision } })
  },
}
