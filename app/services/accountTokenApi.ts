import { mapAccountTokenError } from '@/lib/accountTokens'

export interface ActionMessageResponse {
  message: string
}

export interface ConfirmEmailChangeResponse {
  email: string
  message: string
}

const requestOptions = { credentials: 'same-origin' as const }

export const accountTokenApi = {
  requestEmailChange: (currentPassword: string, newEmail: string) =>
    $fetch<ActionMessageResponse>('/api/auth/email-change/request', {
      ...requestOptions,
      method: 'POST',
      body: { currentPassword, newEmail: newEmail.trim() },
    }),

  confirmEmailChange: (token: string) =>
    $fetch<ConfirmEmailChangeResponse>('/api/auth/email-change/confirm', {
      ...requestOptions,
      method: 'POST',
      body: { token: token.trim() },
    }),

  requestPasswordReset: (email: string) =>
    $fetch<ActionMessageResponse>('/api/auth/password-reset/request', {
      ...requestOptions,
      method: 'POST',
      body: { email: email.trim() },
    }),

  confirmPasswordReset: (token: string, newPassword: string) =>
    $fetch<ActionMessageResponse>('/api/auth/password-reset/confirm', {
      ...requestOptions,
      method: 'POST',
      body: { token: token.trim(), newPassword },
    }),
}

export const accountTokenApiError = mapAccountTokenError
