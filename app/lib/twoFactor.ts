export const TOTP_CODE_LENGTH = 6
export const RECOVERY_CODE_COUNT = 10
export const RECOVERY_CODE_GROUP_SIZE = 4
export const RECOVERY_CODE_GROUP_COUNT = 3
export const RECOVERY_CODE_LENGTH = RECOVERY_CODE_GROUP_SIZE * RECOVERY_CODE_GROUP_COUNT

export type TwoFactorMethod = 'totp' | 'recovery'

export type TwoFactorErrorContext =
  | 'status'
  | 'setup'
  | 'enable'
  | 'disable'
  | 'regenerate'
  | 'verify'

/**
 * Strips whitespace from a TOTP code without silently dropping invalid characters,
 * so non-digit input fails validation explicitly.
 */
export function normalizeTotpCode(value: string): string {
  return value.replace(/\s+/g, '')
}

export function isValidTotpCode(value: string): boolean {
  const normalized = normalizeTotpCode(value)
  return new RegExp(`^\\d{${TOTP_CODE_LENGTH}}$`).test(normalized)
}

/**
 * Removes whitespace and hyphens and uppercases a recovery code for comparison or submission.
 */
export function normalizeRecoveryCode(value: string): string {
  return value.trim().toUpperCase().replace(/[\s-]+/g, '')
}

export function isValidRecoveryCode(value: string): boolean {
  const normalized = normalizeRecoveryCode(value)
  return new RegExp(`^[A-Z0-9]{${RECOVERY_CODE_LENGTH}}$`).test(normalized)
}

/**
 * Formats a 12-character recovery code into XXXX-XXXX-XXXX groups.
 */
export function formatRecoveryCode(value: string): string {
  const normalized = normalizeRecoveryCode(value)
  if (!isValidRecoveryCode(normalized)) return value.trim()

  const groups: string[] = []
  for (let i = 0; i < RECOVERY_CODE_LENGTH; i += RECOVERY_CODE_GROUP_SIZE) {
    groups.push(normalized.slice(i, i + RECOVERY_CODE_GROUP_SIZE))
  }
  return groups.join('-')
}

/**
 * Groups a Base32 manual entry key into readable 4-character blocks.
 */
export function formatManualEntryKey(secret: string): string {
  const normalized = secret.trim().toUpperCase().replace(/[\s=]+/g, '')
  if (!normalized) return ''
  return normalized.match(/.{1,4}/g)?.join(' ') ?? normalized
}

export function isValidOtpauthUri(uri: string): boolean {
  if (!uri || !uri.startsWith('otpauth://totp/')) return false
  return /[?&]secret=[A-Z2-7]+/i.test(uri)
}

export function twoFactorErrorMessage(
  error: unknown,
  fallback: string,
  context?: TwoFactorErrorContext,
): string {
  const failure = error as {
    statusCode?: number
    status?: number
    data?: { message?: string; detail?: string }
  } | null

  const serverMessage = failure?.data?.detail ?? failure?.data?.message
  if (typeof serverMessage === 'string' && serverMessage.trim()) {
    return serverMessage
  }

  const code = failure?.statusCode ?? failure?.status
  if (code === 404 || code === 501) {
    return 'Die 2FA-Schnittstelle ist derzeit nicht verfügbar.'
  }
  if (code === 429) {
    return 'Zu viele Versuche. Bitte warte kurz und versuche es erneut.'
  }
  if (code === 503) {
    return 'Der Dienst ist vorübergehend nicht verfügbar. Bitte versuche es später erneut.'
  }
  if (code === 401) {
    return context === 'verify'
      ? 'Der Bestätigungs- oder Wiederherstellungscode ist ungültig oder abgelaufen.'
      : 'Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.'
  }
  if (code === 409) {
    return 'Die Zwei-Faktor-Authentifizierung ist bereits aktiviert.'
  }
  if (code === 400) {
    if (context === 'setup') return 'Die Einrichtung konnte nicht gestartet werden. Überprüfe dein Passwort.'
    if (context === 'enable') return 'Der Bestätigungscode ist ungültig oder abgelaufen.'
    if (context === 'disable') return 'Passwort oder Bestätigungscode ist nicht korrekt.'
    if (context === 'regenerate') return 'Passwort oder Bestätigungscode ist nicht korrekt.'
    if (context === 'verify') return 'Bitte gib einen gültigen Code ein.'
  }

  return fallback
}
