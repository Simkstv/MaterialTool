import type { CatalogIngredient } from '@/composables/useIngredientCatalog'
import { ingredientCategories } from '@/lib/ingredientCategories'

export interface ParsedIngredient {
  name: string
  amount: number
  unit: string
  category: string
  type: string
}

const PASTE_UNIT_ALIASES: Array<[RegExp, string]> = [
  [/^(?:stk\.?|stück|stueck)$/i, 'Stk.'],
  [/^(?:g|gr|gramm)$/i, 'g'],
  [/^(?:kg|kilo|kilogramm)$/i, 'kg'],
  [/^(?:ml|milliliter)$/i, 'ml'],
  [/^(?:l|liter)$/i, 'l'],
  [/^(?:el|esslöffel|essloeffel)$/i, 'EL'],
  [/^(?:tl|teelöffel|teeloeffel)$/i, 'TL'],
  [/^(?:dose|dosen)$/i, 'Dose'],
  [/^(?:kasten|kästen|kaesten)$/i, 'Kästen'],
]

const PASTE_NUMBER_PATTERN = '(?:\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d+(?:[.,]\\d+)?|½|¼|¾)'
const LEADING_PASTE_REGEX = new RegExp(`^(${PASTE_NUMBER_PATTERN})(?:\\s*[x×](?=\\s|$))?\\s*(.*)$`, 'i')
const TRAILING_PASTE_REGEX = new RegExp(`^(.+?)\\s+(${PASTE_NUMBER_PATTERN})(?:\\s*([a-zA-ZäöüÄÖÜß.×]+))?$`)

export function normalizePastedUnit(token: string): string | null {
  for (const [pattern, unit] of PASTE_UNIT_ALIASES) {
    if (pattern.test(token)) return unit
  }
  return null
}

export function parsePastedNumber(raw: string): number | null {
  if (raw === '½') return 0.5
  if (raw === '¼') return 0.25
  if (raw === '¾') return 0.75

  const normalized = /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(raw)
    ? raw.replace(/\./g, '').replace(',', '.')
    : raw.replace(',', '.')

  const parsed = Number.parseFloat(normalized)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

export function matchPastedCategory(token: string): string | null {
  const lower = token.trim().toLowerCase()
  if (!lower) return null
  return ingredientCategories.find(c => c.label.toLowerCase() === lower)?.label ?? null
}

export function matchPastedType(token: string, availableTypes: string[]): string | null {
  const lower = token.trim().toLowerCase()
  if (!lower) return null
  return availableTypes.find(t => t.toLowerCase() === lower) ?? null
}

export function parseAmountAndUnit(remaining: string): {
  name: string
  amount: number
  unit: string | null
} {
  let text = remaining.trim()
  let amount = 1
  let parsedUnit: string | null = null

  const leadingMatch = text.match(LEADING_PASTE_REGEX)
  if (leadingMatch) {
    const parsed = parsePastedNumber(leadingMatch[1]!)
    if (parsed !== null) {
      amount = parsed
      text = leadingMatch[2]!.trim()

      // Check attached or space-separated unit token (e.g. "500g Mehl" or "500 g Mehl")
      const unitMatch = text.match(/^([a-zA-ZäöüÄÖÜß.]+)\s+(.+)$/)
      if (unitMatch) {
        const candidate = normalizePastedUnit(unitMatch[1]!)
        if (candidate) {
          parsedUnit = candidate
          text = unitMatch[2]!.trim()
        }
      }
      return { name: text, amount, unit: parsedUnit }
    }
  }

  const trailingMatch = text.match(TRAILING_PASTE_REGEX)
  if (trailingMatch) {
    const parsed = parsePastedNumber(trailingMatch[2]!)
    const trailingToken = trailingMatch[3]
    const candidateUnit = trailingToken ? normalizePastedUnit(trailingToken) : null
    const isMultiplier = trailingToken ? /^[x×]$/i.test(trailingToken) : false

    if (parsed !== null && (!trailingToken || candidateUnit !== null || isMultiplier)) {
      amount = parsed
      parsedUnit = candidateUnit
      text = trailingMatch[1]!.trim()
    }
  }

  return { name: text, amount, unit: parsedUnit }
}

export function splitAmountAndUnit(raw: string): { amount: number | undefined; unit: string } {
  const trimmed = raw.trim()
  const match = trimmed.match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/)
  if (!match) return { amount: undefined, unit: 'Stk.' }
  const amount = Number.parseFloat(match[1]!.replace(',', '.'))
  return {
    amount: Number.isFinite(amount) ? amount : undefined,
    unit: match[2]?.trim() || 'Stk.',
  }
}

export function parseIngredientLine(
  rawLine: string,
  options: {
    ingredientTypes: string[]
    findCatalogMatch: (name: string) => CatalogIngredient | undefined
  },
): ParsedIngredient {
  let amount = 1
  let parsedUnit: string | null = null
  let parsedCategory: string | null = null
  let parsedType: string | null = null
  let name = ''

  if (rawLine.includes('\t')) {
    const cells = rawLine.split('\t').map(c => c.trim()).filter(Boolean)
    const remainingCells: string[] = []

    for (const cell of cells) {
      const matchedCategory: string | null = !parsedCategory ? matchPastedCategory(cell) : null
      if (matchedCategory) {
        parsedCategory = matchedCategory
        continue
      }

      const matchedType: string | null = !parsedType ? matchPastedType(cell, options.ingredientTypes) : null
      if (matchedType) {
        parsedType = matchedType
        continue
      }

      const matchedUnit: string | null = !parsedUnit ? normalizePastedUnit(cell) : null
      if (matchedUnit) {
        parsedUnit = matchedUnit
        continue
      }

      const amountCellMatch = cell.match(new RegExp(`^(${PASTE_NUMBER_PATTERN})(?:\\s*([a-zA-ZäöüÄÖÜß.×]+))?$`))
      if (amountCellMatch && amount === 1) {
        const parsed = parsePastedNumber(amountCellMatch[1]!)
        const unitToken = amountCellMatch[2]
        const cellUnit = unitToken ? normalizePastedUnit(unitToken) : null
        const isMultiplier = unitToken ? /^[x×]$/i.test(unitToken) : false
        if (parsed !== null && (!unitToken || cellUnit !== null || isMultiplier)) {
          amount = parsed
          if (cellUnit && !parsedUnit) parsedUnit = cellUnit
          continue
        }
      }

      remainingCells.push(cell)
    }

    const joined = remainingCells.join(' ').replace(/\s{2,}/g, ' ').trim()
    const cleaned = joined.replace(/^[-*•\d.)]+\s+(?=\d|[a-zA-ZäöüÄÖÜß])/, '')
    if (amount === 1) {
      const parsed = parseAmountAndUnit(cleaned)
      name = parsed.name || cleaned
      amount = parsed.amount
      if (parsed.unit && !parsedUnit) parsedUnit = parsed.unit
    }
    else {
      name = cleaned
    }
  }
  else {
    const normalizedSpaces = rawLine.replace(/\s{2,}/g, ' ').trim()
    let remaining = normalizedSpaces.replace(/^[-*•\d.)]+\s+(?=\d|[a-zA-ZäöüÄÖÜß])/, '')

    // Strip trailing category and/or type only when structured (category present or preceded by amount/unit)
    const lastWordMatch = remaining.match(/^(.+?)\s+([^\s]+)$/)
    if (lastWordMatch) {
      const maybeType = matchPastedType(lastWordMatch[2]!, options.ingredientTypes)
      if (maybeType) {
        const beforeType = lastWordMatch[1]!.trim()
        const endsWithCategory = ingredientCategories.some(c =>
          beforeType.toLowerCase().endsWith(c.label.toLowerCase()),
        )
        const endsWithAmount = new RegExp(`\\s${PASTE_NUMBER_PATTERN}(?:\\s*[a-zA-ZäöüÄÖÜß.×]+)?$`).test(beforeType)
        if (endsWithCategory || endsWithAmount) {
          parsedType = maybeType
          remaining = beforeType
        }
      }
    }

    for (const cat of ingredientCategories) {
      if (remaining.toLowerCase().endsWith(` ${cat.label.toLowerCase()}`)) {
        parsedCategory = cat.label
        remaining = remaining.slice(0, remaining.length - cat.label.length).trim()
        break
      }
    }

    const parsed = parseAmountAndUnit(remaining)
    name = parsed.name || normalizedSpaces
    amount = parsed.amount
    parsedUnit = parsed.unit
  }

  const catalogMatch = options.findCatalogMatch(name)
  const category = parsedCategory ?? catalogMatch?.category ?? ''
  const rawType = parsedType ?? catalogMatch?.defaultType ?? ''
  const type = category === 'Obst, Gemüse & Kräuter' && (rawType === 'Vegan' || rawType === 'Vegetarisch')
    ? 'Normal'
    : rawType

  return {
    name,
    amount,
    unit: parsedUnit ?? catalogMatch?.defaultUnit ?? 'Stk.',
    category,
    type,
  }
}
