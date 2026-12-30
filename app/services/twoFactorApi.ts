import type { TwoFactorMethod } from '@/lib/twoFactor'

export interface TwoFactorStatusResponse {
  enabled: boolean
  recoveryCodesRemaining: number
}

export interface TwoFactorSetupResponse {
  manualEntryKey: string
  otpauthUri: string
}

export interface TwoFactorEnableResponse {
  enabled: boolean
  recoveryCodes: string[]
}

export interface TwoFactorRegenerateResponse {
  recoveryCodes: string[]
}

export interface TwoFactorVerifyResponse {
  authenticated: boolean
  requiresTwoFactor: boolean
}

const baseOptions = { credentials: 'same-origin' as const }

export const twoFactorApi = {
  getStatus: (signal?: AbortSignal) =>
    $fetch<TwoFactorStatusResponse>('/api/auth/2fa/status', {
      ...baseOptions,
      method: 'GET',
      signal,
    }),

  setup: (currentPassword: string, signal?: AbortSignal) =>
    $fetch<TwoFactorSetupResponse>('/api/auth/2fa/setup', {
      ...baseOptions,
      method: 'POST',
      body: { currentPassword },
      signal,
    }),

  enable: (code: string, signal?: AbortSignal) =>
    $fetch<TwoFactorEnableResponse>('/api/auth/2fa/enable', {
      ...baseOptions,
      method: 'POST',
      body: { code },
      signal,
    }),

  disable: (
    currentPassword: string,
    code: string,
    method: TwoFactorMethod,
    signal?: AbortSignal,
  ) =>
    $fetch<TwoFactorStatusResponse>('/api/auth/2fa/disable', {
      ...baseOptions,
      method: 'POST',
      body: { currentPassword, code, method },
      signal,
    }),

  regenerateRecoveryCodes: (
    currentPassword: string,
    code: string,
    signal?: AbortSignal,
  ) =>
    $fetch<TwoFactorRegenerateResponse>('/api/auth/2fa/recovery-codes/regenerate', {
      ...baseOptions,
      method: 'POST',
      body: { currentPassword, code },
      signal,
    }),

  verify: (code: string, method: TwoFactorMethod, signal?: AbortSignal) =>
    $fetch<TwoFactorVerifyResponse>('/api/auth/2fa/verify', {
      ...baseOptions,
      method: 'POST',
      body: { code, method },
      signal,
    }),
}
