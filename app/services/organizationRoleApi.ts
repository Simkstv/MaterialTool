import { realtimeClientHeaders } from '@/lib/realtimeEvents'

export interface OrganizationRole {
  id: string
  roleKey: string
  name: string
  isSystem: boolean
}

export interface OrganizationRoleMember {
  id: string
  firstName: string
  lastName: string
  canAssign: boolean
  assigned: boolean
}

export interface OrganizationRoleMemberPage {
  items: OrganizationRoleMember[]
  nextCursor: string | null
}

export function isCustomOrganizationRole(role: OrganizationRole): boolean {
  return !role.isSystem && role.roleKey.startsWith('custom-')
}

const path = (organizationId: string) => `/api/organizations/${encodeURIComponent(organizationId)}/roles`
const rolePath = (org: string, role: string) => `${path(org)}/${encodeURIComponent(role)}`

export const organizationRoleApi = {
  list: (organizationId: string, signal?: AbortSignal) =>
    $fetch<OrganizationRole[]>(path(organizationId), { cache: 'no-store', retry: 0, signal }),
  create: (organizationId: string, name: string) =>
    $fetch<OrganizationRole>(path(organizationId), { method: 'POST', body: { name }, retry: 0 }),
  rename: (org: string, role: string, name: string, expectedName: string) =>
    $fetch<OrganizationRole>(rolePath(org, role), { method: 'PUT', body: { name, expectedName }, retry: 0 }),
  remove: (org: string, role: string) =>
    $fetch<void>(rolePath(org, role), { method: 'DELETE', retry: 0 }),
  members: (org: string, role: string, search: string, afterId?: string, signal?: AbortSignal) =>
    $fetch<OrganizationRoleMemberPage>(`${rolePath(org, role)}/members`, {
      query: { search, afterId }, cache: 'no-store', retry: 0, signal,
    }),
  setMember: (org: string, role: string, member: string, assigned: boolean) =>
    $fetch<void>(`${rolePath(org, role)}/members/${encodeURIComponent(member)}`, {
      method: 'PUT', body: { assigned }, headers: realtimeClientHeaders(), retry: 0,
    }),
}
