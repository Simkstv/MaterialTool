export interface ManagedOrganization { id: string; name: string }
export interface ManagedUser {
  id: string
  firstName: string
  lastName: string
  email: string
  avatarKey: string | null
  isActive: boolean
  hasPassword: boolean
  hasPlatformRole: boolean
  isPlatformAdmin: boolean
  isOrganizationAdmin: boolean
  membershipStatus: string | null
  organizations: string
}
export interface ManagedUserPage { items: ManagedUser[]; nextCursor: string | null }
export interface UserForm { firstName: string; lastName: string; email: string; initialPassword: string; organizationId: string; organizationAdmin: boolean; platformAdmin: boolean }
