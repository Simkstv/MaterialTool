export const STEP_METRIC_REGEX = /(\b\d+(?:[.,]\d+)?(?:\s*[–-]\s*\d+(?:[.,]\d+)?)?\s*(?:Minuten|Minute|Min\.|Sekunden|Sek\.|Stunden|Stunde|Std\.|°C|°)(?!\p{L}))/giu

export const RECIPE_INGREDIENT_CHIP_CLASS = 'inline-block max-w-full align-baseline rounded-md bg-brand-mint px-1.5 py-0.5 text-sm font-medium leading-5 text-brand-mint-foreground'

const LEADING_PUNCT_REGEX = /^[,.;:!?)}\]]/

export interface StepTextPart {
  text: string
  metric: boolean
}

export function needsSpaceBeforeSegment(
  line: Array<{ text?: string }>,
  idx: number,
): boolean {
  if (idx === 0) return false
  const current = line[idx]
  if (!current) return false
  if (current.text && LEADING_PUNCT_REGEX.test(current.text)) return false
  return true
}

export function splitStepTextMetrics(text: string): StepTextPart[] {
  const parts: StepTextPart[] = []
  let lastIndex = 0
  for (const match of text.matchAll(STEP_METRIC_REGEX)) {
    const start = match.index ?? 0
    if (start > lastIndex) {
      parts.push({ text: text.slice(lastIndex, start), metric: false })
    }
    parts.push({ text: match[0], metric: true })
    lastIndex = start + match[0].length
  }
  if (lastIndex < text.length) {
    parts.push({ text: text.slice(lastIndex), metric: false })
  }
  return parts.length ? parts : [{ text, metric: false }]
}

export function scaleIngredientAmount(amount: string, factor: number): string {
  if (!Number.isFinite(factor) || factor <= 0 || factor === 1) return amount
  const trimmed = amount.trim()
  const match = trimmed.match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/)
  if (!match) return amount
  const rawNum = match[1]!
  const rest = match[2] ?? ''
  const value = Number.parseFloat(rawNum.replace(',', '.'))
  if (!Number.isFinite(value)) return amount
  const scaled = value * factor
  const formatted = Number.isInteger(Math.round(scaled * 100) / 100)
    ? String(Math.round(scaled))
    : (Math.round(scaled * 10) / 10).toLocaleString('de-DE', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 1,
      })
  return rest ? `${formatted} ${rest}` : formatted
}
