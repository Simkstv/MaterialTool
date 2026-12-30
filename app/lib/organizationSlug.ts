export const ORGANIZATION_NAME_MAX_LENGTH = 150
export const ORGANIZATION_SLUG_MAX_LENGTH = 100

export function suggestOrganizationSlug(value: string): string {
  return value.trim().toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, ORGANIZATION_SLUG_MAX_LENGTH).replace(/-+$/g, '')
}

export function isValidOrganizationName(value: unknown): value is string {
  if (typeof value !== 'string' || /[\u0000-\u001f\u007f-\u009f]/.test(value)) return false
  const length = value.trim().length
  return length >= 1 && length <= ORGANIZATION_NAME_MAX_LENGTH
}

export function isValidOrganizationSlug(value: string): boolean {
  return value.length <= ORGANIZATION_SLUG_MAX_LENGTH && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
}
