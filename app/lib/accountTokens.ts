import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_REQUIREMENT_HINT,
  isValidPassword,
} from '@/lib/passwordPolicy'

export const EMAIL_MAX_LENGTH = 254
export const ACTION_TOKEN_MIN_LENGTH = 32
export const ACTION_TOKEN_MAX_LENGTH = 128

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const ACTION_TOKEN_PATTERN = /^[A-Za-z0-9_-]+$/

export const NEUTRAL_PASSWORD_RESET_MESSAGE =
  'Wenn ein aktives Konto mit dieser E-Mail-Adresse existiert, senden wir dir einen Link zum Zurücksetzen deines Passworts.'

export function isValidEmail(rawEmail: string): boolean {
  const email = rawEmail.trim()
  if (email.length < 3 || email.length > EMAIL_MAX_LENGTH) return false
  if (/[\u0000-\u001F\u007F]/.test(email)) return false
  return EMAIL_PATTERN.test(email)
}

export function isValidActionToken(rawToken: string): boolean {
  const token = rawToken.trim()
  if (token.length < ACTION_TOKEN_MIN_LENGTH || token.length > ACTION_TOKEN_MAX_LENGTH) return false
  return ACTION_TOKEN_PATTERN.test(token)
}

export function validateEmailChangeRequest(
  currentPassword: string,
  newEmail: string,
  currentEmail?: string,
): string | null {
  if (!currentPassword) {
    return 'Bitte gib dein aktuelles Passwort ein.'
  }
  const normalized = newEmail.trim()
  if (!isValidEmail(normalized)) {
    return 'Bitte gib eine gültige E-Mail-Adresse ein.'
  }
  if (currentEmail && normalized.toLowerCase() === currentEmail.trim().toLowerCase()) {
    return 'Die neue E-Mail-Adresse muss sich von der aktuellen unterscheiden.'
  }
  return null
}

export function validateActionTokenInput(rawToken: string): string | null {
  if (!rawToken.trim()) {
    return 'Bitte gib den Bestätigungscode ein.'
  }
  if (!isValidActionToken(rawToken)) {
    return 'Der Bestätigungscode hat kein gültiges Format.'
  }
  return null
}

export function validatePasswordResetConfirm(
  rawToken: string,
  newPassword: string,
  confirmPassword: string,
): string | null {
  if (!isValidActionToken(rawToken)) {
    return 'Der Link zum Zurücksetzen ist ungültig oder abgelaufen.'
  }
  if (!isValidPassword(newPassword)) {
    return `Das Passwort muss ${PASSWORD_MIN_LENGTH} bis ${PASSWORD_MAX_LENGTH} Zeichen lang sein. ${PASSWORD_REQUIREMENT_HINT}`
  }
  if (newPassword !== confirmPassword) {
    return 'Die Passwörter stimmen nicht überein.'
  }
  return null
}

const ERROR_CODE_MESSAGES: Record<string, string> = {
  INVALID_OR_EXPIRED_TOKEN: 'Der Link oder Code ist ungültig oder abgelaufen.',
  EMAIL_ALREADY_IN_USE: 'Diese E-Mail-Adresse wird bereits verwendet.',
  EMAIL_UNCHANGED: 'Die neue E-Mail-Adresse muss sich von der aktuellen unterscheiden.',
  INVALID_EMAIL: 'Bitte gib eine gültige E-Mail-Adresse ein.',
  INVALID_CURRENT_PASSWORD: 'Das aktuelle Passwort ist nicht korrekt.',
  INVALID_PASSWORD: `Das Passwort muss ${PASSWORD_MIN_LENGTH} bis ${PASSWORD_MAX_LENGTH} Zeichen lang sein.`,
  EMAIL_NOT_CONFIGURED: 'Der E-Mail-Versand ist derzeit nicht konfiguriert.',
  EMAIL_SEND_FAILED: 'Die E-Mail konnte derzeit nicht versendet werden. Bitte versuche es später erneut.',
  TOO_MANY_ATTEMPTS: 'Zu viele Versuche. Bitte warte kurz und versuche es erneut.',
  UNAUTHORIZED: 'Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.',
}

interface ApiErrorShape {
  statusCode?: number
  status?: number
  data?: {
    errorCode?: string
    detail?: string
    message?: string
  }
}

export function mapAccountTokenError(error: unknown, fallback: string): string {
  const failure = error as ApiErrorShape | null
  const errorCode = failure?.data?.errorCode
  if (typeof errorCode === 'string' && ERROR_CODE_MESSAGES[errorCode]) {
    return ERROR_CODE_MESSAGES[errorCode]
  }
  const message = failure?.data?.detail ?? failure?.data?.message
  if (typeof message === 'string' && message.trim()) {
    return message
  }
  const status = failure?.statusCode ?? failure?.status
  if (status === 401) return ERROR_CODE_MESSAGES.UNAUTHORIZED!
  if (status === 409) return ERROR_CODE_MESSAGES.EMAIL_ALREADY_IN_USE!
  if (status === 429) return ERROR_CODE_MESSAGES.TOO_MANY_ATTEMPTS!
  if (status === 503) return ERROR_CODE_MESSAGES.EMAIL_NOT_CONFIGURED!
  return fallback
}
