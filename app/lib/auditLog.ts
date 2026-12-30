import { formatDateDe } from '@/lib/format'

// Audit timestamps are unzoned DATETIME values. Preserve the recorded civil date/time.
export function formatAuditTime(value: string): string {
  try {
    return formatDateDe(value, { day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit' })
  }
  catch { return value }
}
export function auditDateRangeValid(from: string, to: string): boolean {
  const valid = (value: string) => {
    if (!value) return true
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) < 1000 || Number(value.slice(0, 4)) > 9998) return false
    const date = new Date(value + 'T00:00:00Z')
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  }
  return valid(from) && valid(to) && (!from || !to || from <= to)
}
