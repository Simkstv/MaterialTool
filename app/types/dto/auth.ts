import type { OrganizationModuleSettings } from '@/lib/organizationModules'

export interface OrganizationMembershipDto {
  id: string
  slug: string
  name: string
  description: string | null
  logoKey: string | null
  inventoryCode?: string | null
  inventoryCodeLocked?: boolean
  roles: string[]
  permissions: string[]
  modules: OrganizationModuleSettings
  /** Restsekunden eines temporären Zugriffs; `null` bei echter Mitgliedschaft, fehlt bei älterer API. */
  temporaryAccessSeconds?: number | null
}

/**
 * Entspricht der JSON-Antwort von `GET /api/auth/me` (`AuthController.cs`).
 */
export interface AuthUserDto {
  id: string
  firstName: string
  lastName: string
  email: string
  avatarKey: string | null
  memberSince: string
  status: string
  twoFactorEnabled: boolean
  platformRoles: string[]
  platformPermissions: string[]
  organizationPermissions: string[]
  // Missing only with an older API. Never fall back to mock memberships in production.
  organizations?: OrganizationMembershipDto[]
}

export type AuthMeResponseDto =
  | { authenticated: false }
  | { authenticated: true; user: AuthUserDto; passwordConfirmedSeconds: number }

/**
 * Entspricht `POST /api/auth/login` (`AuthController.cs` / `LoginRequest.cs`).
 */
export interface LoginRequestDto {
  email: string
  password: string
}

export interface LoginResponseDto {
  authenticated: boolean
  requiresTwoFactor: boolean
}

/**
 * Entspricht `backend/Models/User.cs` (ohne sensible Felder wie PasswordHash).
 */
export interface UserDto {
  id: number
  firstName: string
  lastName: string
  email: string
  avatarKey: string | null
  authSubject: string | null
  isActive: boolean
  emailVerifiedAt: string | null
  lastLoginAt: string | null
  createdAt: string
  updatedAt: string
  fullName: string
  isEmailVerified: boolean
}

export interface UpdateProfileRequestDto {
  firstName: string
  lastName: string
  email: string
}

export interface ChangePasswordRequestDto {
  currentPassword: string
  newPassword: string
}
