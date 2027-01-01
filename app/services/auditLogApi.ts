import { auditActionsMatching } from '@/lib/auditLabels'

export interface AuditEntry {
  id: string
  organizationId: string | null
  organizationName: string | null
  actorId: string | null
  actorName: string | null
  action: string
  targetType: string | null
  targetId: string | null
  /** Nur für Benutzer, Rollen, Organisationen und Lagerorte, solange es sie noch gibt. */
  targetName: string | null
  recordedAt: string
}
export interface AuditPage { items: AuditEntry[]; nextCursor: string | null }
export interface AuditOrganization { id: string; name: string }
export interface AuditFilters { organizations: AuditOrganization[]; actions: string[] }
export interface AuditDetail { entry: AuditEntry; details: Record<string, string | boolean | string[]> | null; detailsRestricted: boolean }
export type AuditScope = { platform: true; organizationId?: string } | { platform: false; organizationId: string }
export interface AuditQuery { search: string; action: string; from: string; to: string }

function path(scope: AuditScope) {
  return scope.platform ? '/api/platform/audit-log' : `/api/organizations/${encodeURIComponent(scope.organizationId)}/audit-log`
}
function organizationQuery(scope: AuditScope) {
  return scope.platform && scope.organizationId ? { organizationId: scope.organizationId } : {}
}
export const auditLogApi = {
  list: (scope: AuditScope, filters: AuditQuery, beforeId?: string, signal?: AbortSignal) =>
    $fetch<AuditPage>(path(scope), {
      query: { ...organizationQuery(scope), search: filters.search || undefined,
        searchActions: auditActionsMatching(filters.search).join(',') || undefined, action: filters.action || undefined,
        from: filters.from || undefined, to: filters.to || undefined, beforeId, pageSize: 50 },
      cache: 'no-store', retry: 0, signal,
    }),
  filters: (scope: AuditScope, signal?: AbortSignal) =>
    $fetch<AuditFilters>(path(scope) + '/filters', { query: organizationQuery(scope), cache: 'no-store', retry: 0, signal }),
  detail: (scope: AuditScope, id: string, signal?: AbortSignal) =>
    $fetch<AuditDetail>(path(scope) + '/' + encodeURIComponent(id), {
      query: organizationQuery(scope), cache: 'no-store', retry: 0, signal,
    }),
}
