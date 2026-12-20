export const STEP_METRIC_REGEX = /(\b\d+(?:[.,]\d+)?(?:\s*[–-]\s*\d+(?:[.,]\d+)?)?\s*(?:Minuten|Minute|Min\.|Sekunden|Sek\.|Stunden|Stunde|Std\.|°C|°)(?!\p{L}))/giu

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
