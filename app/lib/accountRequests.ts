import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, isValidPassword } from '@/lib/passwordPolicy'

export type AccountRequestStatus = 'pending' | 'approved' | 'rejected'

export interface RegistrationOrganization {
  id: string
  name: string
}

export interface AccountRequestRecord {
  id: string
  organizationId: string
  organizationName: string
  firstName: string
  lastName: string
  email: string
  status: AccountRequestStatus
  reviewedByUserId: string | null
  reviewedByName: string | null
  reviewedAt: string | null
  rejectionReason: string | null
  createdAt: string
}

export interface AccountRequestApprovalResult {
  request: AccountRequestRecord
  userId: string
}

export interface SignupRequestInput {
  organizationId: string
  firstName: string
  lastName: string
  email: string
  password: string
  confirmPassword?: string
}

export interface SignupRequestPayload {
  organizationId: string
  firstName: string
  lastName: string
  email: string
  password: string
}

export type SignupValidationResult =
  | { valid: true; payload: SignupRequestPayload }
  | { valid: false; error: string }

export const ACCOUNT_REQUEST_MAX_NAME_LENGTH = 100
export const ACCOUNT_REQUEST_MAX_EMAIL_LENGTH = 254
export const ACCOUNT_REQUEST_MAX_REASON_LENGTH = 255

export const ACCOUNT_REQUEST_ACCEPTED_MESSAGE =
  'Wenn deine Angaben gültig sind, wurde deine Account-Anfrage entgegengenommen und wird von deiner Organisation geprüft.'

const MAX_UINT64 = 18446744073709551615n
const BIGINT_PATTERN = /^[1-9][0-9]{0,19}$/
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f-\u009f]/
const SIMPLE_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const STATUS_SET = new Set<string>(['pending', 'approved', 'rejected'])

export class InvalidAccountRequestResponse extends Error {}

function invalidResponse(message = 'Die API hat ungültige Daten für Account-Anfragen geliefert.'): never {
  throw new InvalidAccountRequestResponse(message)
}

function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalidResponse()
  return value as Record<string, unknown>
}

export function isBigIntId(value: unknown): value is string {
  return typeof value === 'string' && BIGINT_PATTERN.test(value) && BigInt(value) <= MAX_UINT64
}

export function isOrganizationId(value: unknown): value is string {
  return isBigIntId(value)
}

function requireBigIntId(value: unknown): string {
  if (!isBigIntId(value)) invalidResponse('Ungültige ID in der API-Antwort.')
  return value
}

export function isValidPersonName(value: unknown): value is string {
  if (typeof value !== 'string' || CONTROL_CHAR_PATTERN.test(value)) return false
  const trimmed = value.trim()
  return trimmed.length >= 1 && trimmed.length <= ACCOUNT_REQUEST_MAX_NAME_LENGTH
}

export function isValidEmail(value: unknown): value is string {
  if (typeof value !== 'string' || CONTROL_CHAR_PATTERN.test(value)) return false
  const trimmed = value.trim().toLowerCase()
  return trimmed.length >= 3
    && trimmed.length <= ACCOUNT_REQUEST_MAX_EMAIL_LENGTH
    && SIMPLE_EMAIL_PATTERN.test(trimmed)
}

export function isValidRejectionReason(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return true
  if (typeof value !== 'string' || CONTROL_CHAR_PATTERN.test(value)) return false
  return value.trim().length <= ACCOUNT_REQUEST_MAX_REASON_LENGTH
}

export function isAccountRequestStatus(value: unknown): value is AccountRequestStatus {
  return typeof value === 'string' && STATUS_SET.has(value)
}

export function validateSignupRequest(input: SignupRequestInput): SignupValidationResult {
  if (!isValidPersonName(input.firstName)) {
    return { valid: false, error: 'Bitte gib einen gültigen Vornamen ein (1 bis 100 Zeichen).' }
  }
  if (!isValidPersonName(input.lastName)) {
    return { valid: false, error: 'Bitte gib einen gültigen Nachnamen ein (1 bis 100 Zeichen).' }
  }
  if (!isValidEmail(input.email)) {
    return { valid: false, error: 'Bitte gib eine gültige E-Mail-Adresse ein.' }
  }
  if (!isValidPassword(input.password)) {
    return {
      valid: false,
      error: `Das Passwort muss ${PASSWORD_MIN_LENGTH} bis ${PASSWORD_MAX_LENGTH} Zeichen lang sein.`,
    }
  }
  if (input.confirmPassword !== undefined && input.password !== input.confirmPassword) {
    return { valid: false, error: 'Die Passwörter stimmen nicht überein.' }
  }
  if (!isOrganizationId(input.organizationId)) {
    return { valid: false, error: 'Bitte wähle eine gültige Organisation aus.' }
  }

  return {
    valid: true,
    payload: {
      organizationId: input.organizationId,
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      email: input.email.trim().toLowerCase(),
      password: input.password,
    },
  }
}

export function mapRegistrationOrganizations(raw: unknown): RegistrationOrganization[] {
  if (!Array.isArray(raw)) invalidResponse('Die Organisationsliste konnte nicht verarbeitet werden.')

  const seen = new Set<string>()
  return raw.map((entry) => {
    const item = asObject(entry)
    const id = requireBigIntId(item.id)
    if (seen.has(id)) invalidResponse('Die Organisationsliste enthält doppelte IDs.')
    seen.add(id)
    if (typeof item.name !== 'string') invalidResponse('Die Organisationsliste enthält einen ungültigen Namen.')
    const name = item.name.trim()
    if (!name || name.length > 200 || CONTROL_CHAR_PATTERN.test(name)) {
      invalidResponse('Die Organisationsliste enthält einen ungültigen Namen.')
    }
    return { id, name }
  })
}

export function mapAccountRequest(raw: unknown): AccountRequestRecord {
  const item = asObject(raw)
  const id = requireBigIntId(item.id)
  const organizationId = requireBigIntId(item.organizationId)

  if (typeof item.organizationName !== 'string' || !item.organizationName.trim()) invalidResponse()
  if (!isValidPersonName(item.firstName) || !isValidPersonName(item.lastName)) invalidResponse()
  if (!isValidEmail(item.email)) invalidResponse()
  if (!isAccountRequestStatus(item.status)) invalidResponse()
  if (typeof item.createdAt !== 'string' || !Number.isFinite(Date.parse(item.createdAt))) invalidResponse()

  const reviewedByUserId = item.reviewedByUserId === null || item.reviewedByUserId === undefined
    ? null
    : requireBigIntId(item.reviewedByUserId)

  const reviewedByName = item.reviewedByName === null || item.reviewedByName === undefined
    ? null
    : (typeof item.reviewedByName === 'string' && !CONTROL_CHAR_PATTERN.test(item.reviewedByName)
        ? item.reviewedByName.trim() || null
        : invalidResponse())

  const reviewedAt = item.reviewedAt === null || item.reviewedAt === undefined
    ? null
    : (typeof item.reviewedAt === 'string' && Number.isFinite(Date.parse(item.reviewedAt))
        ? item.reviewedAt
        : invalidResponse())

  const rejectionReason = item.rejectionReason === null || item.rejectionReason === undefined
    ? null
    : (typeof item.rejectionReason === 'string' && isValidRejectionReason(item.rejectionReason)
        ? item.rejectionReason.trim() || null
        : invalidResponse())

  return {
    id,
    organizationId,
    organizationName: item.organizationName.trim(),
    firstName: item.firstName.trim(),
    lastName: item.lastName.trim(),
    email: item.email.trim().toLowerCase(),
    status: item.status,
    reviewedByUserId,
    reviewedByName,
    reviewedAt,
    rejectionReason,
    createdAt: item.createdAt,
  }
}

export function mapAccountRequestList(raw: unknown, expectedOrganizationId: string): AccountRequestRecord[] {
  const expected = requireBigIntId(expectedOrganizationId)
  if (!Array.isArray(raw)) invalidResponse()
  return raw.map((entry) => {
    const mapped = mapAccountRequest(entry)
    if (mapped.organizationId !== expected) {
      invalidResponse('Die API hat Anfragen einer anderen Organisation geliefert.')
    }
    return mapped
  })
}

export function mapPlatformAccountRequestList(raw: unknown): AccountRequestRecord[] {
  if (!Array.isArray(raw)) invalidResponse()
  return raw.map(mapAccountRequest)
}

export function mapAccountRequestApproval(raw: unknown, expectedOrganizationId: string): AccountRequestApprovalResult {
  const expected = requireBigIntId(expectedOrganizationId)
  const item = asObject(raw)
  const request = mapAccountRequest(item.request)
  if (request.organizationId !== expected) {
    invalidResponse('Die API hat eine Anfrage einer anderen Organisation geliefert.')
  }
  const userId = requireBigIntId(item.userId)
  return { request, userId }
}

export function accountRequestsPath(organizationId: string): string {
  if (!isOrganizationId(organizationId)) throw new Error('Ungültige Organisations-ID.')
  return `/api/organizations/${organizationId}/account-requests`
}

export function accountRequestActionPath(
  organizationId: string,
  requestId: string,
  action: 'approve' | 'reject',
): string {
  if (!isBigIntId(requestId)) throw new Error('Ungültige Anfrage-ID.')
  return `${accountRequestsPath(organizationId)}/${requestId}/${action}`
}

export function accountRequestErrorMessage(
  error: unknown,
  fallback = 'Deine Account-Anfrage konnte nicht verarbeitet werden. Bitte versuche es erneut.',
): string {
  if (error instanceof InvalidAccountRequestResponse) return error.message
  const failure = error as {
    statusCode?: number
    status?: number
    data?: { message?: string; detail?: string; errorCode?: string }
  } | null

  const code = failure?.statusCode ?? failure?.status
  const errorCode = failure?.data?.errorCode
  if (code === 409) {
    if (errorCode === 'ACCOUNT_REQUEST_NOT_PENDING') {
      return 'Diese Account-Anfrage wurde bereits bearbeitet.'
    }
    if (errorCode === 'EMAIL_ALREADY_EXISTS') {
      return 'Ein Konto mit dieser E-Mail-Adresse existiert bereits.'
    }
    return 'Die Anfrage konnte wegen eines Konflikts nicht abgeschlossen werden.'
  }

  const serverMessage = failure?.data?.detail ?? failure?.data?.message
  if (typeof serverMessage === 'string' && serverMessage.trim()) return serverMessage.trim()

  switch (code) {
    case 400: return 'Bitte überprüfe deine Eingaben.'
    case 401: return 'Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.'
    case 403: return 'Du hast keine Berechtigung für diese Aktion.'
    case 404: return 'Die Account-Anfrage wurde nicht gefunden.'
    case 429: return 'Zu viele Versuche. Bitte warte kurz und versuche es erneut.'
    default: return fallback
  }
}
