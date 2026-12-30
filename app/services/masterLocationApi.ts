export interface MasterLocation { id: string; name: string; revision: number; archived: boolean }

export function validLocationName(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 255 && !/[\u0000-\u001f\u007f-\u009f]/.test(value)
}
function path(org: string) { return `/api/organizations/${encodeURIComponent(org)}/master-data/locations` }
function itemPath(org: string, id: string) { return path(org) + '/' + encodeURIComponent(id) }
const options = { cache: 'no-store' as const, retry: 0 }
export const masterLocationApi = {
  list: (org: string, signal?: AbortSignal) =>
    $fetch<MasterLocation[]>(path(org), { ...options, signal }),
  suggestions: (org: string, signal?: AbortSignal) =>
    $fetch<string[]>(path(org) + '/suggestions', { ...options, signal }),
  create: (org: string, name: string) =>
    $fetch<MasterLocation>(path(org), { ...options, method: 'POST', body: { name: name.trim() } }),
  rename: (org: string, row: MasterLocation, name: string) =>
    $fetch<MasterLocation>(itemPath(org, row.id), { ...options, method: 'PUT', body: { name: name.trim(), revision: row.revision } }),
  state: (org: string, row: MasterLocation, archived: boolean) =>
    $fetch<MasterLocation>(itemPath(org, row.id) + '/state', { ...options, method: 'PUT', body: { archived, revision: row.revision } }),
}
