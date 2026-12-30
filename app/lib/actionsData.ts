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

const GERMAN_WEEKDAYS_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] as const

// TODO(backend): Echte Aktionsliste aus der API laden
export const MOCK_ACTIONS: ActionItem[] = [
  {
    id: 'sommerlager-2026',
    title: 'Sommerlager 2026',
    startDate: '2026-07-18',
    endDate: '2026-07-31',
    location: 'Schwarzwald',
    scope: 'Stamm',
    participantsLabel: '40 TN',
    icon: 'tent',
    color: 'indigo',
    hasContent: true,
  },
  {
    id: 'pfingstlager-2026',
    title: 'Pfingstlager 2026',
    startDate: '2026-05-22',
    endDate: '2026-05-25',
    location: 'Sauerland',
    scope: 'Stamm',
    participantsLabel: '36 TN',
    icon: 'trees',
    color: 'mint',
    hasContent: true,
  },
  {
    id: 'halloween-2026',
    title: 'Halloween-Stammestag 2026',
    startDate: '2026-10-31',
    endDate: '2026-10-31',
    location: 'Gemeindehaus',
    scope: 'Stamm',
    participantsLabel: '52 TN',
    icon: 'flame',
    color: 'amber',
    hasContent: true,
  },
  {
    id: 'sommerlager-2027',
    title: 'Sommerlager 2027',
    startDate: '2027-05-14',
    endDate: '2027-05-27',
    location: 'Westerwald',
    scope: 'Stamm',
    participantsLabel: '42 TN',
    icon: 'tent',
    color: 'indigo',
    hasContent: true,
  },
  {
    id: 'pfingstlager-2027',
    title: 'Pfingstlager 2027',
    startDate: '2027-05-14',
    endDate: '2027-05-17',
    location: 'Eifel',
    scope: 'Stamm',
    participantsLabel: '38 TN',
    icon: 'trees',
    color: 'mint',
    hasContent: true,
  },
  {
    id: 'jupfi-wochenende-2027',
    title: 'Jupfi-Wochenende',
    startDate: '2027-06-12',
    endDate: '2027-06-14',
    location: 'Hütte Berg',
    scope: 'Jupfis',
    participantsLabel: '14 TN (ca.)',
    icon: 'backpack',
    color: 'blue',
    hasContent: true,
  },
  {
    id: 'world-scout-jamboree-2027',
    title: 'World Scout Jamboree',
    startDate: '2027-07-30',
    endDate: '2027-08-10',
    location: 'Gdańsk',
    scope: 'International',
    participantsLabel: '8 TN',
    icon: 'sparkles',
    color: 'rose',
    hasContent: false,
  },
  {
    id: 'dioezesan-lager-2027',
    title: 'Diözesan-Lager (DiLa)',
    startDate: '2027-08-02',
    endDate: '2027-08-10',
    location: 'Rüthen',
    scope: 'Diözese',
    participantsLabel: '~60 TN',
    icon: 'compass',
    color: 'amber',
    hasContent: false,
  },
  {
    id: 'halloween-2027',
    title: 'Halloween-Stammestag',
    startDate: '2027-10-31',
    endDate: '2027-10-31',
    location: 'Gemeindehaus',
    scope: 'Stamm',
    participantsLabel: '~55 TN',
    icon: 'flame',
    color: 'amber',
    hasContent: false,
  },
  {
    id: 'rover-huettentour-2027',
    title: 'Rover-Hüttentour',
    startDate: '2027-11-19',
    endDate: '2027-11-21',
    location: 'Schwarzwald',
    scope: 'Rover',
    participantsLabel: 'TN offen',
    icon: 'mountain',
    color: 'rose',
    hasContent: false,
  },
  {
    id: 'leiter-wochenende-2027',
    title: 'Leiter-Wochenende',
    startDate: '2027-12-04',
    endDate: '2027-12-06',
    location: 'Jugendhaus',
    scope: 'Leiter',
    participantsLabel: '~18 TN',
    icon: 'utensils',
    color: 'mint',
    hasContent: false,
  },
  {
    id: 'sommerlager-2028',
    title: 'Sommerlager 2028',
    startDate: '2028-05-26',
    endDate: '2028-06-08',
    location: 'Ort offen',
    scope: 'Stamm',
    participantsLabel: 'TN offen',
    icon: 'tent',
    color: 'indigo',
    hasContent: false,
  },
]

export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y ?? 2027, (m ?? 1) - 1, d ?? 1)
}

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

export function formatDateRange(action: ActionItem): string {
  const start = actionCalendarDate(action.startDate)
  const end = actionCalendarDate(action.endDate)
  const sDay = start.getUTCDate()
  const eDay = end.getUTCDate()
  const sMonth = GERMAN_MONTHS[start.getUTCMonth()]
  const eMonth = GERMAN_MONTHS[end.getUTCMonth()]

  if (action.startDate === action.endDate) {
    return `${sDay}. ${sMonth}`
  }
  if (start.getUTCMonth() === end.getUTCMonth()) {
    return `${sDay}.–${eDay}. ${sMonth}`
  }
  return `${sDay}. ${sMonth}–${eDay}. ${eMonth}`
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

export function formatCountdown(action: ActionItem, now: Date = new Date()): string {
  const today = berlinCalendarDate(now).getTime()
  const start = actionCalendarDate(action.startDate).getTime()
  const end = actionCalendarDate(action.endDate).getTime()

  if (end < today) return 'vergangen'
  if (start <= today && today <= end) return 'läuft gerade'

  const diffDays = Math.round((start - today) / 86_400_000)
  if (diffDays === 1) return 'morgen'
  if (diffDays < 14) return `in ${diffDays} Tagen`
  if (diffDays < 60) {
    const weeks = Math.round(diffDays / 7)
    return weeks === 1 ? 'in 1 Woche' : `in ${weeks} Wochen`
  }
  const months = Math.max(1, Math.round(diffDays / 30.44))
  return months === 1 ? 'in 1 Monat' : `in ${months} Monaten`
}

/**
 * Automatic status derivation (zero manual dropdowns):
 * - Only returns 'planning' when the action has real content AND is not yet over.
 */
export function isActionInPlanning(action: ActionItem, now: Date = new Date()): boolean {
  const today = berlinCalendarDate(now).getTime()
  const end = actionCalendarDate(action.endDate).getTime()
  return action.hasContent && end >= today
}

export function formatTimeSummary(action: ActionItem, now: Date = new Date()): string {
  return `${formatDateRange(action)} · ${formatDurationLabel(action)} · ${formatCountdown(action, now)}`
}

export function formatAgendaSummary(action: ActionItem, now: Date = new Date()): string {
  return `${formatDurationLabel(action)} · ${formatCountdown(action, now)}`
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
