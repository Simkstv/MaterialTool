import { organizationModules } from '@/lib/organizationModules'

/** Einstieg in die App. Die Middleware leitet von hier auf die Startseite des Kontos weiter. */
export const HOME_ROUTE = '/'

/** `/dashboard` ist die frühere Übersicht; alte Links sollen weiter ankommen. */
export function isHomeRoute(path: string): boolean {
  return path === HOME_ROUTE || path.replace(/\/+$/, '').toLowerCase() === '/dashboard'
}

/**
 * Aktionen, sonst die erste erlaubte Seite der Navigation, sonst das Profil.
 * Die Verwaltung zählt nicht dazu: Sie verlangt erst das Passwort, und wer dort
 * abbricht, käme sonst immer wieder zur Abfrage zurück.
 */
export function resolveHomePath(canOpen: (path: string) => boolean): string {
  const pages = organizationModules.filter(item => !('mobileOnly' in item))
  const first = canOpen('/actions') ? '/actions' : pages.find(item => canOpen(item.url))?.url
  return first ?? '/user'
}
