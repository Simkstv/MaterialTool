export interface PublicRegistrationSettings {
  signupEnabled: boolean
  signupNotice: string
}
export interface PlatformSettings extends PublicRegistrationSettings {
  revision: number
  updatedAt: string | null
}

export function validSignupNotice(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 500 && !/[\u0000-\u001f\u007f-\u009f]/.test(value)
}

function publicSettings(raw: unknown): PublicRegistrationSettings {
  const value = raw as Partial<PublicRegistrationSettings> | null
  if (!value || typeof value.signupEnabled !== 'boolean' || !validSignupNotice(value.signupNotice))
    throw new Error('Ungültige Registrierungseinstellungen.')
  return { signupEnabled: value.signupEnabled, signupNotice: value.signupNotice }
}
function adminSettings(raw: unknown): PlatformSettings {
  const data = publicSettings(raw)
  const value = raw as PlatformSettings
  if (!Number.isInteger(value.revision) || value.revision < 1 || value.revision > 4294967295
    || (value.updatedAt !== null && (typeof value.updatedAt !== 'string' || !Number.isFinite(Date.parse(value.updatedAt)))))
    throw new Error('Ungültige Systemeinstellungen.')
  return { ...data, revision: value.revision, updatedAt: value.updatedAt }
}

const options = { cache: 'no-store' as const, retry: 0 }
export const platformSettingsApi = {
  async get(signal?: AbortSignal): Promise<PlatformSettings> {
    return adminSettings(await $fetch<unknown>('/api/platform/settings', { ...options, signal }))
  },
  async update(signupEnabled: boolean, signupNotice: string, expectedRevision: number): Promise<PlatformSettings> {
    if (typeof signupEnabled !== 'boolean' || !validSignupNotice(signupNotice)
      || !Number.isInteger(expectedRevision) || expectedRevision < 1 || expectedRevision > 4294967295)
      throw new Error('Ungültige Systemeinstellungen.')
    return adminSettings(await $fetch<unknown>('/api/platform/settings', {
      ...options, method: 'PUT', body: { signupEnabled, signupNotice: signupNotice.trim(), expectedRevision },
    }))
  },
  async registration(signal?: AbortSignal): Promise<PublicRegistrationSettings> {
    return publicSettings(await $fetch<unknown>('/api/auth/registration-settings', { ...options, signal }))
  },
}
