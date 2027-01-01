import { HOME_ROUTE } from '@/lib/homePath'

export const PASSWORD_CONFIRMATION_PATH = '/confirm-password'

const confirmedRoots = ['/admin', '/toolverwaltung']

/** Bereiche, die das Backend nur nach erneuter Passworteingabe freigibt. */
export function requiresPasswordConfirmation(path: string): boolean {
  const normalized = path.toLowerCase()
  return confirmedRoots.some(root => normalized === root || normalized.startsWith(`${root}/`))
}

/** Ziel nach der Bestätigung; nur Pfade der geschützten Bereiche, sonst die Startseite. */
export function passwordConfirmationTarget(value: unknown): string {
  if (typeof value !== 'string') return HOME_ROUTE
  const path = value.split(/[?#]/, 1)[0] ?? ''
  return requiresPasswordConfirmation(path) ? value : HOME_ROUTE
}
