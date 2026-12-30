export function formatMinutes(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60)
  const mins = totalMinutes % 60
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
}

export const APP_TIME_ZONE = 'Europe/Berlin'

const berlinDateParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: APP_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** A UTC-backed calendar date, not a timestamp. Use UTC getters for calendar arithmetic. */
export function berlinCalendarDate(now: Date = new Date()): Date {
  const parts = berlinDateParts.formatToParts(now)
  const part = (type: string) => Number(parts.find(value => value.type === type)?.value)
  return new Date(Date.UTC(part('year'), part('month') - 1, part('day')))
}

/** Date-only and legacy unzoned DATETIME values retain their calendar/wall-clock fields.
 *  Only timestamps with an explicit offset are interpreted as instants.
 */
function displayDate(value: Date | string): { date: Date, timeZone: string } {
  if (typeof value !== 'string') return { date: value, timeZone: APP_TIME_ZONE }
  const wallClock = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?$/.test(value)
  return wallClock
    ? { date: new Date(value.length === 10 ? value + 'T00:00:00Z' : value.replace(' ', 'T') + 'Z'), timeZone: 'UTC' }
    : { date: new Date(value), timeZone: APP_TIME_ZONE }
}

export function formatDateDe(
  value: Date | string,
  options: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric' },
): string {
  const { date, timeZone } = displayDate(value)
  return new Intl.DateTimeFormat('de-DE', { ...options, timeZone }).format(date)
}

export function formatDateTimeShort(isoString?: string): string {
  if (!isoString) return ''
  try {
    return formatDateDe(isoString, {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  }
  catch {
    return ''
  }
}

export function formatTimeShort(isoString?: string): string {
  if (!isoString) return ''
  try {
    return formatDateDe(isoString, { hour: '2-digit', minute: '2-digit' })
  }
  catch {
    return ''
  }
}
