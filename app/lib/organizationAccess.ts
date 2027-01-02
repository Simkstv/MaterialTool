export interface AccessOrganization { id: string; name: string }

export const accessDurations = [
  { minutes: 30, label: '30 Minuten' },
  { minutes: 60, label: '1 Stunde' },
  { minutes: 240, label: '4 Stunden' },
] as const

export const ACCESS_REASON_MIN_LENGTH = 10
export const ACCESS_REASON_MAX_LENGTH = 500

/** Dieselben Regeln wie im Backend (`OrganizationAccessPolicy.NormalizeReason`). */
export function accessReasonError(reason: string): string | null {
  const text = reason.trim()
  if (text.length < ACCESS_REASON_MIN_LENGTH) return `Bitte gib einen Grund mit mindestens ${ACCESS_REASON_MIN_LENGTH} Zeichen an.`
  if (text.length > ACCESS_REASON_MAX_LENGTH) return `Der Grund darf maximal ${ACCESS_REASON_MAX_LENGTH} Zeichen lang sein.`
  if (/[\u0000-\u001f\u007f-\u009f]/.test(text)) return 'Bitte schreibe den Grund ohne Zeilenumbrüche.'
  return null
}

/** Eintrag aus `/api/auth/me`, der nur für die Dauer einer Freigabe besteht. */
export function isTemporaryOrganization(organization: { temporaryAccessSeconds?: number | null }): boolean {
  return typeof organization.temporaryAccessSeconds === 'number'
}

/** Nur echte Mitgliedschaften, ohne temporären Zugriff. */
export function memberOrganizations<T extends { temporaryAccessSeconds?: number | null }>(organizations: readonly T[]): T[] {
  return organizations.filter(organization => !isTemporaryOrganization(organization))
}

/** Fremd ist jede Organisation ohne aktive Mitgliedschaft. */
export function isForeignOrganization(organizationId: string, memberOrganizationIds: readonly string[]): boolean {
  return !memberOrganizationIds.includes(organizationId)
}

/** Sich selbst trägt niemand in eine fremde Organisation ein; das Backend lehnt es immer ab. */
export function assignableOrganizations<T extends { id: string }>(
  organizations: readonly T[], ownAccount: boolean, memberOrganizationIds: readonly string[],
): T[] {
  return organizations.filter(({ id }) => !ownAccount || !isForeignOrganization(id, memberOrganizationIds))
}

export function formatRemainingTime(seconds: number): string {
  if (seconds < 60) return `Noch ${seconds} Sek.`
  const minutes = Math.ceil(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const parts = [hours && `${hours} Std.`, minutes % 60 && `${minutes % 60} Min.`].filter(Boolean)
  return `Noch ${parts.join(' ')}`
}

export function apiErrorCode(error: unknown): string | undefined {
  return (error as { data?: { errorCode?: string } } | null)?.data?.errorCode
}

/** Wie ein API-Fehler aufgebaut, damit die Ansichten `detail` wie gewohnt anzeigen. */
export class AccessDeclinedError extends Error {
  readonly data: { detail: string }
  constructor(organizationName: string) {
    super('Organization access declined')
    this.data = { detail: `Ohne Zugriff auf „${organizationName}“ ist das nicht möglich.` }
  }
}

/** Die Anfrage wurde abgelehnt, der Zugriff läuft inzwischen wieder. */
export class AccessRenewedError extends Error {
  readonly data = { detail: 'Der Zugriff war abgelaufen und läuft jetzt wieder. Bitte führe die Aktion erneut aus.' }
}
