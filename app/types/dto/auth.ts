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
