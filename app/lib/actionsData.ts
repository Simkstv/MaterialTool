import { berlinCalendarDate } from '@/lib/format'
import type { ActionColorKey, ActionIconKey } from '@/lib/actionAppearance'
import type { ActionSticker } from '@/lib/actionStickers'

export const ACTION_SCOPES = [
  'Stamm',
  'Wös',
  'Jupfis',
  'Pfadis',
  'Rover',
  'Leiter',
  'Diözese',
  'Bundeslager/-aktion',
  'International',
] as const

export type ActionScope = (typeof ACTION_SCOPES)[number]

export interface ActionItem {
  id: string
  title: string
  /** ISO date YYYY-MM-DD */
  startDate: string
  /** ISO date YYYY-MM-DD */
  endDate: string
  location: string
  scope: ActionScope
  participantsLabel: string
  icon: ActionIconKey
  color: ActionColorKey
  /** Saved die-cut stickers from the API (live mode) */
  stickers?: ActionSticker[]
  /** Automatically derived from backend content (Planer/Einkauf/Material/Vorlage) */
  hasContent: boolean
  /** Alle Aufgaben vor dem Beginn sind erledigt, die Aktion ist nicht mehr „In Planung“ */
  isReady?: boolean
  /** Whether the current user is assigned to this action (creator, workgroup member, or participant) */
  isAssigned?: boolean
  /** false: nur die Karte ist sichtbar, zum Öffnen braucht es den Code der AK-Leitung */
  canAccess?: boolean
}

export const GERMAN_MONTHS = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
] as const

const GERMAN_MONTHS_COMPACT = [
  'Jan.',
  'Feb.',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'Aug.',
  'Sept.',
  'Okt.',
  'Nov.',
  'Dez.',
] as const

const GERMAN_WEEKDAYS_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] as const

// UTC-backed dates keep day arithmetic independent of DST and host timezone.
function actionCalendarDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y ?? 2027, (m ?? 1) - 1, d ?? 1))
}

export function getActionYear(action: ActionItem): number {
  return actionCalendarDate(action.startDate).getUTCFullYear()
}

export function getActionMonthIndex(action: ActionItem): number {
  return actionCalendarDate(action.startDate).getUTCMonth()
}

export function getDurationDays(action: ActionItem): number {
  const start = actionCalendarDate(action.startDate).getTime()
  const end = actionCalendarDate(action.endDate).getTime()
  return Math.max(1, Math.round((end - start) / 86_400_000) + 1)
}

export function formatDurationLabel(action: ActionItem): string {
  const days = getDurationDays(action)
  return days === 1 ? '1 Tag' : `${days} Tage`
}

type DateRange = Pick<ActionItem, 'startDate' | 'endDate'>

function joinDateRange(range: DateRange, monthNames: readonly string[]): string {
  const start = actionCalendarDate(range.startDate)
  const end = actionCalendarDate(range.endDate)
  const sDay = start.getUTCDate()
  const eDay = end.getUTCDate()
  const sMonth = monthNames[start.getUTCMonth()]
  const eMonth = monthNames[end.getUTCMonth()]

  if (range.startDate === range.endDate) {
    return `${sDay}. ${sMonth}`
  }
  if (start.getUTCMonth() === end.getUTCMonth()) {
    return `${sDay}.–${eDay}. ${sMonth}`
  }
  return `${sDay}. ${sMonth}–${eDay}. ${eMonth}`
}

export function formatDateRange(action: ActionItem): string {
  return joinDateRange(action, GERMAN_MONTHS)
}

/** Kurzform für schmale mobile Karten, z. B. „30. Juli–10. Aug.“ */
export function formatCompactDateRange(range: DateRange): string {
  return joinDateRange(range, GERMAN_MONTHS_COMPACT)
}

export function formatWeekdayShort(iso: string): string {
  return GERMAN_WEEKDAYS_SHORT[actionCalendarDate(iso).getUTCDay()] ?? ''
}

export function formatAgendaWeekdayRange(action: ActionItem): string {
  const start = actionCalendarDate(action.startDate)
  const end = actionCalendarDate(action.endDate)
  const sw = GERMAN_WEEKDAYS_SHORT[start.getUTCDay()]
  const ew = GERMAN_WEEKDAYS_SHORT[end.getUTCDay()]
  if (action.startDate === action.endDate) return sw ?? ''
  return `${sw}–${ew}`
}

export function formatAgendaDayRange(action: ActionItem): string {
  const start = actionCalendarDate(action.startDate)
  const end = actionCalendarDate(action.endDate)
  if (action.startDate === action.endDate) return `${start.getUTCDate()}.`
  return `${start.getUTCDate()}.–${end.getUTCDate()}.`
}

/**
 * Automatic status derivation (zero manual dropdowns):
 * - Only returns 'planning' when the action has real content, is not yet over AND still has open tasks.
 */
export function isActionInPlanning(action: ActionItem, now: Date = new Date()): boolean {
  const today = berlinCalendarDate(now).getTime()
  const end = actionCalendarDate(action.endDate).getTime()
  return action.hasContent && !action.isReady && end >= today
}

export interface ActionFilters {
  /** Nur Aktionen, denen man zugeordnet ist */
  mine: boolean
  /** Nur Aktionen „In Planung“ */
  planning: boolean
  /** Eine der gewählten Ebenen/Stufen; leer = alle */
  scopes: readonly ActionScope[]
}

/** Zwischen den Kriterien gilt UND, innerhalb der Ebenen ODER. */
export function matchesActionFilters(
  action: ActionItem,
  filters: ActionFilters,
  now: Date = new Date(),
): boolean {
  if (filters.mine && action.isAssigned !== true) return false
  if (filters.planning && !isActionInPlanning(action, now)) return false
  return filters.scopes.length === 0 || filters.scopes.includes(action.scope)
}

export interface ActionFilterCounts {
  mine: number
  planning: number
  scopes: Record<ActionScope, number>
}

/** Treffer je Option, wenn nur die jeweils anderen Kriterien gelten. */
export function countActionFilterOptions(
  actions: readonly ActionItem[],
  filters: ActionFilters,
  now: Date = new Date(),
): ActionFilterCounts {
  const count = (override: Partial<ActionFilters>) =>
    actions.filter(action => matchesActionFilters(action, { ...filters, ...override }, now)).length

  return {
    mine: count({ mine: true }),
    planning: count({ planning: true }),
    scopes: Object.fromEntries(
      ACTION_SCOPES.map(scope => [scope, count({ scopes: [scope] })]),
    ) as Record<ActionScope, number>,
  }
}

/** Monate, deren Reihe im Raster komplett leer ist und deshalb flach dargestellt wird. */
export function getFlatMonthIndexes(actionCounts: readonly number[], columns = 2): Set<number> {
  const flat = new Set<number>()
  for (let start = 0; start < actionCounts.length; start += columns) {
    const row = actionCounts.slice(start, start + columns)
    if (row.some(count => count > 0)) continue
    row.forEach((_, offset) => flat.add(start + offset))
  }
  return flat
}

export type ActionSeason = 'spring' | 'summer' | 'autumn' | 'winter'

export function getMonthSeason(monthIndex: number): ActionSeason {
  if (monthIndex >= 2 && monthIndex <= 4) return 'spring'
  if (monthIndex >= 5 && monthIndex <= 7) return 'summer'
  if (monthIndex >= 8 && monthIndex <= 10) return 'autumn'
  return 'winter'
}

export function getActionSurfaceColor(color: ActionColorKey): string {
  switch (color) {
    case 'mint':
      return 'color-mix(in srgb, var(--brand-mint) 90%, var(--background))'
    case 'amber':
      return 'color-mix(in srgb, var(--brand-amber) 85%, var(--background))'
    case 'yellow':
      return 'color-mix(in srgb, var(--status-repair) 90%, var(--background))'
    case 'blue':
      return 'var(--status-out)'
    case 'rose':
      return 'color-mix(in srgb, var(--status-empty) 90%, var(--background))'
    case 'cosmos':
      return '#191840'
    case 'ember':
      return '#4a1d0e'
    case 'holo':
      return '#eef2ff'
    case 'indigo':
    default:
      return 'color-mix(in srgb, var(--brand-indigo) 90%, var(--background))'
  }
}

export function getActionCardClass(color: ActionColorKey): string {
  switch (color) {
    case 'mint':
      return 'bg-brand-mint text-brand-mint-foreground'
    case 'amber':
      return 'bg-brand-amber text-brand-amber-foreground'
    case 'yellow':
      return 'bg-status-repair text-status-repair-foreground'
    case 'blue':
      return 'bg-status-out text-status-out-foreground'
    case 'rose':
      return 'bg-status-empty text-status-empty-foreground'
    case 'cosmos':
      return 'action-card-theme-cosmos'
    case 'ember':
      return 'action-card-theme-ember'
    case 'holo':
      return 'action-card-theme-holo'
    case 'indigo':
    default:
      return 'bg-brand-indigo text-brand-indigo-foreground'
  }
}

export function getAgendaBarClass(color: ActionColorKey): string {
  switch (color) {
    case 'mint':
      return 'bg-brand-mint/65 text-brand-mint-foreground hover:bg-brand-mint/90 group-hover:bg-brand-mint/90'
    case 'amber':
      return 'bg-brand-amber/60 text-brand-amber-foreground hover:bg-brand-amber/85 group-hover:bg-brand-amber/85'
    case 'yellow':
      return 'bg-status-repair/70 text-status-repair-foreground hover:bg-status-repair group-hover:bg-status-repair'
    case 'blue':
      return 'bg-status-out/70 text-status-out-foreground hover:bg-status-out group-hover:bg-status-out'
    case 'rose':
      return 'bg-status-empty/65 text-status-empty-foreground hover:bg-status-empty/90 group-hover:bg-status-empty/90'
    case 'cosmos':
      return 'action-badge-cosmos opacity-90 hover:opacity-100 group-hover:opacity-100'
    case 'ember':
      return 'action-badge-ember opacity-90 hover:opacity-100 group-hover:opacity-100'
    case 'holo':
      return 'action-badge-holo opacity-90 hover:opacity-100 group-hover:opacity-100'
    case 'indigo':
    default:
      return 'bg-brand-indigo/65 text-brand-indigo-foreground hover:bg-brand-indigo/90 group-hover:bg-brand-indigo/90'
  }
}
