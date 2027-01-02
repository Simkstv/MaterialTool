import { ingredientCategories } from '@/lib/ingredientCategories'

export interface AggregatedIngredient {
  key: string
  name: string
  category: string
  amountLabel: string
  amountHint?: string
  recipeCount: number
  isCustom?: boolean
  customId?: string
}

export interface CustomShoppingItemInput {
  id: string
  name: string
  amount: string
  category: string
}

const KNOWN_QUICK_UNITS = /^(?:g|kg|ml|l|el|tl|stk\.?|stück|x|packung|packungen|pck\.?|paket|pakete|rolle|rollen|dose|dosen|flasche|flaschen|kiste|kisten|kasten|kästen|becher|glas|gläser|bund|beutel|tüte|tüten|sack|säcke|tafel|tafeln|scheibe|scheiben)$/i

const CATEGORY_KEYWORD_RULES: Array<{ category: string; pattern: RegExp }> = [
  {
    category: 'Drogerie',
    pattern: /(?:klopapier|toilettenpapier|spüli|spülmittel|seife|handseife|müll|küchenrolle|zewa|schwamm|schwämme|lappen|putz|reiniger|desinfektion|zahnpasta|zahnbürste|duschgel|shampoo|deo|taschentücher|waschmittel|serviette|alufolie|frischhaltefolie|backpapier|gefrierbeutel|hygiene|tampon|binde)/i,
  },
  {
    category: 'Getränke',
    pattern: /(?:wasser|sprudel|saft|schorle|cola|limo|fanta|spezi|eistee|getränk|bier|wein|limonade|sirup)/i,
  },
  {
    category: 'Obst, Gemüse & Kräuter',
    pattern: /(?:apfel|äpfel|banane|tomate|gurke|karotte|möhre|zwiebel|knoblauch|kartoffel|salat|paprika|zitrone|limette|orange|beere|obst|gemüse|kräuter|basilikum|petersilie|ingwer|broccoli|brokkoli|zucchini|pilz|champignon)/i,
  },
  {
    category: 'Brot / Gebäck',
    pattern: /(?:brot|brötchen|toast|baguette|croissant|laugen|brezel|gebäck|kuchen|stuten|wrap|fladenbrot)/i,
  },
  {
    category: 'Milchprodukte, Käse, Eier & Co.',
    pattern: /(?:käse|butter|margarine|joghurt|quark|sahne|frischkäse|mozzarella|parmesan|feta|milch|schmand|crème|\beier\b|\bei\b)/i,
  },
  {
    category: 'Kaffee & Tee',
    pattern: /(?:kaffee|espresso|filterkaffee|cappuccino|teebeutel|\btee\b)/i,
  },
  {
    category: 'Snack & Süßwaren',
    pattern: /(?:schokolade|schoko|chips|keks|kekse|gummibärchen|haribo|riegel|snack|süß|popcorn|salzstangen|bonbon|nutella)/i,
  },
  {
    category: 'Gewürze',
    pattern: /(?:salz|pfeffer|paprikapulver|curry|oregano|thymian|zimt|muskat|gewürz|brühe)/i,
  },
]

export function guessShoppingCategory(name: string): string {
  for (const rule of CATEGORY_KEYWORD_RULES) {
    if (rule.pattern.test(name)) return rule.category
  }
  return 'Sonstiges'
}

/**
 * Zerlegt schnelle Eingaben in beliebiger Reihenfolge in Name, Menge und Kategorie:
 * z. B. "2 Spüli", "2x Zwiebeln", "Zwiebeln 2", "Zwiebeln 2x", "Zwiebeln x2",
 * "2 Packungen Klopapier", "Klopapier 2 Packungen", "500g Kaffee" oder "Klopapier".
 */
function capitalizeFirst(value: string): string {
  if (!value) return value
  return value.charAt(0).toUpperCase() + value.slice(1)
}

function cleanQty(raw: string): string {
  return raw.replace(/[x×]/gi, '').trim()
}

export function parseQuickShoppingItem(raw: string): {
  name: string
  amount: string
  category: string
} | null {
  const trimmed = raw.trim().replace(/\s+/g, ' ')
  if (!trimmed) return null

  let amount = ''
  let name = trimmed

  // 1) Zahl + optionale Einheit am Anfang: "2x Zwiebeln", "2 x Zwiebeln", "500g Kaffee", "2 Packungen Klopapier", "2 Spüli"
  const leadingMatch = trimmed.match(/^(?:[x×]\s*)?(\d+(?:[.,]\d+)?)(?:\s*[x×])?(?:\s+([a-zäöüß.]+))?\s+(.+)$/i)
  // 2) Zusammengezogene Zahl+Einheit am Anfang: "500g Kaffee"
  const leadingCompactUnit = trimmed.match(/^(\d+(?:[.,]\d+)?)([a-zäöüß.]+)\s+(.+)$/i)

  if (leadingCompactUnit && KNOWN_QUICK_UNITS.test(leadingCompactUnit[2]!)) {
    const unit = leadingCompactUnit[2]!.toLowerCase()
    amount = unit === 'x' ? leadingCompactUnit[1]! : `${leadingCompactUnit[1]!} ${leadingCompactUnit[2]!}`
    name = leadingCompactUnit[3]!.trim()
  }
  else if (leadingMatch) {
    const qty = cleanQty(leadingMatch[1]!)
    const maybeUnit = leadingMatch[2]
    const rest = leadingMatch[3]!.trim()

    if (maybeUnit && KNOWN_QUICK_UNITS.test(maybeUnit)) {
      amount = maybeUnit.toLowerCase() === 'x' ? qty : `${qty} ${maybeUnit}`
      name = rest
    }
    else {
      amount = qty
      name = maybeUnit ? `${maybeUnit} ${rest}` : rest
    }
  }
  else {
    // 3) Zahl + optionale Einheit am Ende: "Zwiebeln 2", "Zwiebeln 2x", "Zwiebeln x2", "Kaffee 500g", "Klopapier 2 Packungen"
    const trailingCompactUnit = trimmed.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)([a-zäöüß.]+)$/i)
    const trailingUnitMatch = trimmed.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s+([a-zäöüß.]+)$/i)
    const trailingQtyMatch = trimmed.match(/^(.+?)\s+(?:[x×]\s*)?(\d+(?:[.,]\d+)?)(?:\s*[x×])?$/i)

    if (trailingCompactUnit && KNOWN_QUICK_UNITS.test(trailingCompactUnit[3]!)) {
      const unit = trailingCompactUnit[3]!.toLowerCase()
      name = trailingCompactUnit[1]!.trim()
      amount = unit === 'x' ? trailingCompactUnit[2]! : `${trailingCompactUnit[2]!} ${trailingCompactUnit[3]!}`
    }
    else if (trailingUnitMatch && KNOWN_QUICK_UNITS.test(trailingUnitMatch[3]!)) {
      const unit = trailingUnitMatch[3]!.toLowerCase()
      name = trailingUnitMatch[1]!.trim()
      amount = unit === 'x' ? trailingUnitMatch[2]! : `${trailingUnitMatch[2]!} ${trailingUnitMatch[3]!}`
    }
    else if (trailingQtyMatch) {
      name = trailingQtyMatch[1]!.trim()
      amount = cleanQty(trailingQtyMatch[2]!)
    }
  }

  const finalName = capitalizeFirst(name.trim())
  return {
    name: finalName,
    amount: amount.trim(),
    category: guessShoppingCategory(finalName),
  }
}

export interface ShoppingCategoryGroup {
  category: string
  items: AggregatedIngredient[]
}

interface ParsedAmount {
  value: number
  unit: string
}

function parseAmount(raw: string): ParsedAmount | null {
  const match = raw.trim().match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/)
  if (!match) return null
  const num = Number.parseFloat(match[1]!.replace(',', '.'))
  if (!Number.isFinite(num)) return null
  return {
    value: num,
    unit: (match[2] ?? '').trim(),
  }
}

function formatNumber(value: number, maxDecimals = 1): string {
  const factor = 10 ** maxDecimals
  // + 0 macht aus -0 eine 0, sonst steht „-0“ in der Liste
  const rounded = Math.round(value * factor) / factor + 0
  if (Number.isInteger(rounded)) {
    return rounded.toLocaleString('de-DE')
  }
  return rounded.toLocaleString('de-DE', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  })
}

const LIQUID_INGREDIENT_REGEX = /(?:öl|essig|sojasoße|sojasauce|sauce|soße|wasser|brühe|milch|sahne|wein|sirup|honig|saft|balsamico|passata)/i

const COUNTABLE_UNITS = new Set([
  'zehe',
  'zehen',
  'stk',
  'stk.',
  'stück',
  'dose',
  'dosen',
  'bund',
  'glas',
  'gläser',
  'packung',
  'packungen',
  'pck',
  'pck.',
  'becher',
  'flasche',
  'flaschen',
  'knolle',
  'knollen',
  'kopf',
  'köpfe',
  'ei',
  'eier',
  'scheibe',
  'scheiben',
  'zweig',
  'zweige',
  'stange',
  'stangen',
])

const SPOON_ML_FACTORS: Record<string, number> = {
  el: 15,
  tl: 5,
}

function isLiquidIngredient(name: string): boolean {
  return LIQUID_INGREDIENT_REGEX.test(name)
}

function formatScaledUnit(value: number, unitKey: string, unitLabel: string): string {
  if (unitKey === 'g' && value >= 1000) {
    return `${formatNumber(value / 1000, 2)} kg`
  }
  if (unitKey === 'ml' && value >= 1000) {
    return `${formatNumber(value / 1000, 2)} l`
  }
  if (COUNTABLE_UNITS.has(unitKey)) {
    const ceiled = Math.ceil(value - 1e-9)
    return unitLabel ? `${formatNumber(ceiled, 0)} ${unitLabel}` : formatNumber(ceiled, 0)
  }
  const formatted = formatNumber(value, unitKey === 'kg' || unitKey === 'l' ? 2 : 1)
  return unitLabel ? `${formatted} ${unitLabel}` : formatted
}

function normalizeUnitEntry(value: number, unit: string): { unitKey: string; unitLabel: string; value: number } {
  const lower = unit.toLowerCase()
  if (lower === 'kg') {
    return { unitKey: 'g', unitLabel: 'g', value: value * 1000 }
  }
  if (lower === 'l') {
    return { unitKey: 'ml', unitLabel: 'ml', value: value * 1000 }
  }
  return { unitKey: lower, unitLabel: unit, value }
}

function normalizeIngredientKey(name: string): string {
  return name.trim().toLowerCase()
}

const categoryOrder = new Map(
  ingredientCategories.map((cat, idx) => [cat.label, idx] as const),
)

export interface ShoppingListDayLabelInput {
  dayNumber: number
  shortLabel: string
  date: string
}

/**
 * Erzeugt automatisch einen klaren Titel aus Aktionsname und ausgewählten Wochentagen,
 * z. B. "Sommerlager · Fr", "Sommerlager · Fr–Sa" oder "Sommerlager · Fr, So–Mo".
 */
export function formatShoppingListDaysTitle(
  days: ShoppingListDayLabelInput[],
  actionTitle?: string,
): string {
  const prefix = actionTitle?.trim()
  if (days.length === 0) return prefix || 'Einkaufsliste'

  const uniqueByNumber = new Map<number, ShoppingListDayLabelInput>()
  for (const day of days) {
    if (!uniqueByNumber.has(day.dayNumber)) {
      uniqueByNumber.set(day.dayNumber, day)
    }
  }

  const sorted = Array.from(uniqueByNumber.values()).sort((a, b) => a.dayNumber - b.dayNumber)
  let daysLabel: string

  if (sorted.length === 1) {
    daysLabel = sorted[0]!.shortLabel
  }
  else {
    const ranges: Array<{ start: ShoppingListDayLabelInput; end: ShoppingListDayLabelInput }> = []
    let start = sorted[0]!
    let end = sorted[0]!

    for (let i = 1; i < sorted.length; i += 1) {
      const current = sorted[i]!
      if (current.dayNumber === end.dayNumber + 1) {
        end = current
      }
      else {
        ranges.push({ start, end })
        start = current
        end = current
      }
    }
    ranges.push({ start, end })

    daysLabel = ranges
      .map(({ start: s, end: e }) => (
        s.dayNumber === e.dayNumber
          ? s.shortLabel
          : `${s.shortLabel}–${e.shortLabel}`
      ))
      .join(', ')
  }

  return prefix ? `${prefix} · ${daysLabel}` : daysLabel
}

export interface ShoppingListRecipeInput {
  recipe: {
    portions: number
    ingredients: ReadonlyArray<{ name: string, amount: string, category: string }>
  }
  portions: number
}

/**
 * Portionen für ein Rezept: eigene Angabe der Liste, sonst die Personenzahl der Aktion.
 * Ohne Personenzahl (0) gelten die Portionen aus dem Rezept.
 */
export function resolveRecipePortions(
  override: number | undefined,
  defaultPortions: number | undefined,
  recipePortions: number,
): number {
  if (override !== undefined && override > 0) return override
  if (defaultPortions !== undefined && defaultPortions > 0) return defaultPortions
  return recipePortions > 0 ? recipePortions : 1
}

export function aggregateShoppingList(
  entries: ShoppingListRecipeInput[],
  customItems: CustomShoppingItemInput[] = [],
): ShoppingCategoryGroup[] {
  interface Accumulator {
    key: string
    name: string
    category: string
    unitTotals: Map<string, { unitLabel: string; value: number }>
    rawExtras: string[]
    recipeCount: number
  }

  const map = new Map<string, Accumulator>()

  for (const { recipe, portions } of entries) {
    const basePortions = recipe.portions > 0 ? recipe.portions : 1
    const factor = portions / basePortions

    for (const ingredient of recipe.ingredients) {
      const key = normalizeIngredientKey(ingredient.name)
      const category = ingredient.category?.trim() || 'Sonstiges'
      let acc = map.get(key)
      if (!acc) {
        acc = {
          key,
          name: ingredient.name.trim(),
          category,
          unitTotals: new Map(),
          rawExtras: [],
          recipeCount: 0,
        }
        map.set(key, acc)
      }
      acc.recipeCount += 1

      const parsed = parseAmount(ingredient.amount)
      if (parsed) {
        const normalized = normalizeUnitEntry(parsed.value * factor, parsed.unit)
        const existing = acc.unitTotals.get(normalized.unitKey)
        if (existing) {
          existing.value += normalized.value
        }
        else {
          acc.unitTotals.set(normalized.unitKey, {
            unitLabel: normalized.unitLabel,
            value: normalized.value,
          })
        }
      }
      else if (ingredient.amount.trim()) {
        acc.rawExtras.push(ingredient.amount.trim())
      }
    }
  }

  const groups = new Map<string, AggregatedIngredient[]>()

  for (const acc of map.values()) {
    const parts: string[] = []
    const hintParts: string[] = []
    const liquid = isLiquidIngredient(acc.name)

    for (const [unitKey, entry] of acc.unitTotals.entries()) {
      const spoonMl = liquid ? SPOON_ML_FACTORS[unitKey] : undefined
      if (spoonMl) {
        const rawMl = entry.value * spoonMl
        const roundedMl = Math.max(5, Math.round(rawMl / 5) * 5)
        parts.push(`≈ ${formatScaledUnit(roundedMl, 'ml', 'ml')}`)
        hintParts.push(`${formatNumber(entry.value, 1)} ${entry.unitLabel}`)
      }
      else {
        parts.push(formatScaledUnit(entry.value, unitKey, entry.unitLabel))
      }
    }
    if (acc.rawExtras.length) {
      parts.push(...Array.from(new Set(acc.rawExtras)))
    }

    const item: AggregatedIngredient = {
      key: acc.key,
      name: acc.name,
      category: acc.category,
      amountLabel: parts.join(' + '),
      amountHint: hintParts.length > 0 ? hintParts.join(' + ') : undefined,
      recipeCount: acc.recipeCount,
    }

    const list = groups.get(acc.category) ?? []
    list.push(item)
    groups.set(acc.category, list)
  }

  for (const custom of customItems) {
    const name = custom.name.trim()
    if (!name) continue
    const category = custom.category.trim() || 'Drogerie'
    const item: AggregatedIngredient = {
      key: `custom:${custom.id}`,
      name,
      category,
      amountLabel: custom.amount.trim(),
      recipeCount: 0,
      isCustom: true,
      customId: custom.id,
    }
    const list = groups.get(category) ?? []
    list.push(item)
    groups.set(category, list)
  }

  return Array.from(groups.entries())
    .sort(([a], [b]) => {
      const idxA = categoryOrder.get(a) ?? Number.MAX_SAFE_INTEGER
      const idxB = categoryOrder.get(b) ?? Number.MAX_SAFE_INTEGER
      if (idxA !== idxB) return idxA - idxB
      return a.localeCompare(b, 'de')
    })
    .map(([category, items]) => ({
      category,
      items: items.sort((a, b) => a.name.localeCompare(b.name, 'de')),
    }))
}

export interface ShoppingListSummaryList {
  recipePortionOverrides: Record<string, number>
  customItems: CustomShoppingItemInput[]
  hiddenIngredientKeys?: string[]
  checkedIngredientKeys: string[]
}

export interface ShoppingListSummaryEntry {
  key: string
  recipe: ShoppingListRecipeInput['recipe']
  day: ShoppingListDayLabelInput
}

export interface ShoppingListSummary {
  title: string
  totalIngredients: number
  checkedCount: number
}

/** Titel und Fortschritt einer Einkaufsliste, ausgeblendete Zutaten zählen nicht mit. */
export function summarizeShoppingList(
  list: ShoppingListSummaryList,
  entries: ShoppingListSummaryEntry[],
  options: { actionTitle?: string, defaultPortions?: number } = {},
): ShoppingListSummary {
  const hidden = new Set(list.hiddenIngredientKeys ?? [])
  const checked = new Set(list.checkedIngredientKeys)
  const items = aggregateShoppingList(
    entries.map(entry => ({
      recipe: entry.recipe,
      portions: resolveRecipePortions(
        list.recipePortionOverrides[entry.key],
        options.defaultPortions,
        entry.recipe.portions,
      ),
    })),
    list.customItems,
  )
    .flatMap(group => group.items)
    .filter(item => !hidden.has(item.key))

  return {
    title: formatShoppingListDaysTitle(entries.map(entry => entry.day), options.actionTitle),
    totalIngredients: items.length,
    checkedCount: items.filter(item => checked.has(item.key)).length,
  }
}

/**
 * Formatiert eine Einkaufsliste als gut lesbaren Klartext (nach Kategorien sortiert),
 * ideal zum Einfügen in eine E-Mail an den Markt (z. B. Kaufland-Vorbestellung).
 */
export function formatShoppingListAsText(
  title: string,
  groups: ShoppingCategoryGroup[],
): string {
  const totalCount = groups.reduce((sum, group) => sum + group.items.length, 0)
  const lines: string[] = [
    `Einkaufsliste: ${title}`,
    `${totalCount} ${totalCount === 1 ? 'Artikel' : 'Artikel'}`,
  ]

  for (const group of groups) {
    if (group.items.length === 0) continue
    lines.push('', group.category.toUpperCase())
    for (const item of group.items) {
      const amount = item.amountLabel
        ? item.amountHint
          ? `${item.amountLabel} (${item.amountHint})`
          : item.amountLabel
        : ''
      lines.push(amount ? `- ${item.name}: ${amount}` : `- ${item.name}`)
    }
  }

  return lines.join('\n')
}

function escapeCsvCell(value: string): string {
  if (/[;"\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`
  }
  return value
}

/**
 * Exportiert eine Einkaufsliste als Excel-kompatible UTF-8-CSV (mit BOM & Semikolon-Trenner).
 */
export function formatShoppingListAsCsv(groups: ShoppingCategoryGroup[]): string {
  const rows: string[] = ['Kategorie;Artikel;Menge;Hinweis']

  for (const group of groups) {
    for (const item of group.items) {
      rows.push([
        escapeCsvCell(group.category),
        escapeCsvCell(item.name),
        escapeCsvCell(item.amountLabel),
        escapeCsvCell(item.amountHint ?? ''),
      ].join(';'))
    }
  }

  return `\uFEFF${rows.join('\r\n')}`
}

export function buildShoppingListExportFilename(title: string, ext: string): string {
  const slug = title
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${slug || 'einkaufsliste'}.${ext}`
}
