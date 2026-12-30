export interface ProfileUpdateResponse {
  firstName: string
  lastName: string
}

export interface AvatarUpdateResponse {
  avatarKey: string
}

const options = { credentials: 'same-origin' as const }

export const accountApi = {
  updateProfile: (firstName: string, lastName: string) =>
    $fetch<ProfileUpdateResponse>('/api/auth/profile', {
      ...options,
      method: 'PUT',
      body: { firstName, lastName },
    }),

  updateAvatar: (avatarKey: string) =>
    $fetch<AvatarUpdateResponse>('/api/auth/avatar', {
      ...options,
      method: 'PUT',
      body: { avatarKey },
    }),

  changePassword: (currentPassword: string, newPassword: string) =>
    $fetch<void>('/api/auth/change-password', {
      ...options,
      method: 'POST',
      body: { currentPassword, newPassword },
    }),

  confirmPassword: (password: string) =>
    $fetch<{ passwordConfirmedSeconds: number }>('/api/auth/confirm-password', {
      ...options,
      method: 'POST',
      body: { password },
      retry: 0,
    }),
}

export function accountApiError(error: unknown, fallback: string): string {
  const failure = error as { statusCode?: number; status?: number; data?: { message?: string; detail?: string } } | null
  const message = failure?.data?.detail ?? failure?.data?.message
  if (typeof message === 'string' && message.trim()) return message
  const code = failure?.statusCode ?? failure?.status
  if (code === 401) return 'Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.'
  if (code === 429) return 'Zu viele Versuche. Bitte warte kurz und versuche es erneut.'
  return fallback
}
