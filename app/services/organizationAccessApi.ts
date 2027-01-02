export interface AccessGrant {
  id: string
  organizationId: string
  reason: string
  createdAt: string
  expiresAt: string
  remainingSeconds: number
}
export interface AccessHistoryItem {
  id: string
  personName: string
  reason: string
  createdAt: string
  expiresAt: string
  /** Nur gesetzt, wenn der Zugriff vor Ablauf beendet wurde */
  endedAt: string | null
  activityCount: number
}
export interface AccessActivity {
  id: string
  kind: 'read' | 'change' | 'delete'
  area: string
  targetId: string | null
  createdAt: string
}
export interface AccessPage<T> { items: T[]; nextCursor: string | null }

const options = { cache: 'no-store' as const, retry: 0 }
const grantPath = (organizationId: string) =>
  `/api/platform/organizations/${encodeURIComponent(organizationId)}/access-grant`
const historyPath = (organizationId: string) =>
  `/api/organizations/${encodeURIComponent(organizationId)}/access-history`

export const organizationAccessApi = {
  create: (organizationId: string, body: { reason: string; minutes: number }): Promise<AccessGrant> =>
    $fetch<AccessGrant>(grantPath(organizationId), { ...options, method: 'POST', body }),
  listActive: (signal?: AbortSignal): Promise<AccessGrant[]> =>
    $fetch<AccessGrant[]>('/api/platform/access-grants', { ...options, signal }),
  /** IDs aller Organisationen mit eigener aktiver Mitgliedschaft, auch gesperrter und archivierter. */
  listMemberships: (signal?: AbortSignal): Promise<string[]> =>
    $fetch<string[]>('/api/platform/access-memberships', { ...options, signal }),
  end: (organizationId: string): Promise<void> =>
    $fetch<void>(grantPath(organizationId), { ...options, method: 'DELETE' }),
  history: (organizationId: string, beforeId?: string, signal?: AbortSignal): Promise<AccessPage<AccessHistoryItem>> =>
    $fetch<AccessPage<AccessHistoryItem>>(historyPath(organizationId), { ...options, query: { beforeId }, signal }),
  activities: (organizationId: string, grantId: string, beforeId?: string, signal?: AbortSignal): Promise<AccessPage<AccessActivity>> =>
    $fetch<AccessPage<AccessActivity>>(`${historyPath(organizationId)}/${encodeURIComponent(grantId)}/activities`, {
      ...options, query: { beforeId }, signal,
    }),
}
