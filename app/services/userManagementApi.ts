import type { ManagedOrganization, ManagedUser, ManagedUserPage, UserForm } from '@/types/dto/userManagement'
import { realtimeClientHeaders } from '@/lib/realtimeEvents'
export function userAdminPath(org?: string) {
  return org ? `/api/organizations/${encodeURIComponent(org)}/users` : '/api/platform/users'
}
export const userManagementApi = {
  organizations: () => $fetch<ManagedOrganization[]>('/api/user-administration/organizations'),
  list: (org: string | undefined, search: string, afterId?: string) => $fetch<ManagedUserPage>(userAdminPath(org), { query: { search, afterId, pageSize: 50 } }),
  /** Plattformweite Sicht, nur für Tool-Admins. */
  get: (id: string) => $fetch<ManagedUser>(`${userAdminPath()}/${id}`, { cache: 'no-store' }),
  create: (org: string | undefined, form: UserForm) => $fetch<ManagedUser>(userAdminPath(org), { method: 'POST', body: { ...form, organizationId: form.organizationId || null }, headers: realtimeClientHeaders() }),
  update: (org: string | undefined, id: string, form: UserForm) => $fetch<ManagedUser>(`${userAdminPath(org)}/${id}`, { method: 'PUT', body: { firstName: form.firstName, lastName: form.lastName, email: form.email }, headers: realtimeClientHeaders() }),
  setRoles: (org: string, id: string, roleIds: string[], expectedRoleIds: string[]) => $fetch<ManagedUser>(`${userAdminPath(org)}/${id}/roles`, { method: 'PUT', body: { roleIds, expectedRoleIds }, headers: realtimeClientHeaders() }),
  platformAdmin: (id: string, isAdmin: boolean) => $fetch<ManagedUser>(`${userAdminPath()}/${id}/platform-admin`, { method: 'PATCH', body: { isAdmin }, headers: realtimeClientHeaders() }),
  status: (id: string, isActive: boolean) => $fetch<ManagedUser>(`${userAdminPath()}/${id}/status`, { method: 'PATCH', body: { isActive }, headers: realtimeClientHeaders() }),
  remove: (org: string | undefined, id: string) => $fetch(`${userAdminPath(org)}/${id}`, { method: 'DELETE', headers: realtimeClientHeaders() }),
  addMember: (id: string, org: string, isAdmin: boolean) => $fetch<ManagedUser>(`${userAdminPath()}/${id}/organizations/${org}`, { method: 'POST', body: { isAdmin }, headers: realtimeClientHeaders() }),
}
