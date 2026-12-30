import { realtimeClientHeaders, isValidRealtimeId } from '@/lib/realtimeEvents'

export interface OrganizationRole {
  id: string
  roleKey: string
  name: string
  isSystem: boolean
  isProtected: boolean
  canAssign: boolean
  memberCount: number
  permissionCount: number
  assigned: boolean
}

function validId(id: string) {
  if (!isValidRealtimeId(id) || BigInt(id) > 18446744073709551615n) throw new Error('Ungültige ID.')
  return id
}

function path(org: string) {
  return `/api/organizations/${validId(org)}/roles`
}

function memberPath(org: string, member: string) {
  return `${path(org)}/members/${validId(member)}`
}

function validate(data: unknown): OrganizationRole[] {
  if (!Array.isArray(data) || data.some(role => !role || typeof role !== 'object'
    || !isValidRealtimeId(role.id) || typeof role.name !== 'string' || typeof role.roleKey !== 'string'
    || typeof role.isSystem !== 'boolean' || typeof role.isProtected !== 'boolean'
    || typeof role.canAssign !== 'boolean' || typeof role.assigned !== 'boolean'
    || !Number.isSafeInteger(role.memberCount) || role.memberCount < 0
    || !Number.isSafeInteger(role.permissionCount) || role.permissionCount < 0)
    || new Set(data.map(role => role.id)).size !== data.length) {
    throw new Error('Ungültige Rollendaten.')
  }
  return data as OrganizationRole[]
}

const options = { credentials: 'same-origin', cache: 'no-store', retry: 0 } as const
const mutation = () => ({ ...options, headers: realtimeClientHeaders() })

export const organizationRolesApi = {
  list: async (org: string, member?: string) =>
    validate(await $fetch(member ? memberPath(org, member) : path(org), options)),
  create: async (org: string, name: string) =>
    validate(await $fetch(path(org), { ...mutation(), method: 'POST', body: { name } })),
  rename: async (org: string, id: string, name: string) =>
    validate(await $fetch(`${path(org)}/${validId(id)}`, { ...mutation(), method: 'PUT', body: { name } })),
  remove: async (org: string, id: string) =>
    validate(await $fetch(`${path(org)}/${validId(id)}`, { ...mutation(), method: 'DELETE' })),
  assign: async (org: string, member: string, roleIds: string[], expectedRoleIds: string[]) =>
    validate(await $fetch(memberPath(org, member), {
      ...mutation(), method: 'PUT', body: { roleIds, expectedRoleIds },
    })),
}
