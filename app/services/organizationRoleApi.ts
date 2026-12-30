export interface OrganizationRole {
  id: string
  roleKey: string
  name: string
  isSystem: boolean
}

const path = (organizationId: string) => `/api/organizations/${encodeURIComponent(organizationId)}/roles`

export const organizationRoleApi = {
  list: (organizationId: string, signal?: AbortSignal) =>
    $fetch<OrganizationRole[]>(path(organizationId), { cache: 'no-store', retry: 0, signal }),
  create: (organizationId: string, name: string) =>
    $fetch<OrganizationRole>(path(organizationId), { method: 'POST', body: { name }, retry: 0 }),
}
