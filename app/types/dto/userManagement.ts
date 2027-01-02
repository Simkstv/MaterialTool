export interface ManagedOrganization { id: string; name: string; logoKey?: string | null }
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
  /** Alle Mitgliedschaften, auch eingeladene und gesperrte; nur in der plattformweiten Abfrage gefüllt. */
  memberOrganizations: ManagedOrganization[]
  /** Rollen in der angefragten Organisation, leer in der plattformweiten Liste. */
  roles: { id: string; name: string }[]
}
export interface ManagedUserPage { items: ManagedUser[]; nextCursor: string | null }
export interface UserForm { firstName: string; lastName: string; email: string; initialPassword: string; organizationId: string; organizationAdmin: boolean; platformAdmin: boolean }
