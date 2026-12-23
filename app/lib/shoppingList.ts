import { ingredientCategories } from '@/lib/ingredientCategories'
import type { RecipeOption } from '@/composables/useRecipes'

export interface AggregatedIngredient {
  key: string
  name: string
  category: string
  amountLabel: string
  recipeCount: number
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

function formatNumber(value: number): string {
  const rounded = Math.round(value * 100) / 100
  if (Number.isInteger(rounded)) {
    return rounded.toLocaleString('de-DE')
  }
  return (Math.round(value * 10) / 10).toLocaleString('de-DE', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  })
}

function normalizeIngredientKey(name: string): string {
  return name.trim().toLowerCase()
}

const categoryOrder = new Map(
  ingredientCategories.map((cat, idx) => [cat.label, idx] as const),
)

export function aggregateShoppingList(
  recipes: RecipeOption[],
  portions: number,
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

  for (const recipe of recipes) {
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
        const unitKey = parsed.unit.toLowerCase()
        const existing = acc.unitTotals.get(unitKey)
        const scaled = parsed.value * factor
        if (existing) {
          existing.value += scaled
        }
        else {
          acc.unitTotals.set(unitKey, { unitLabel: parsed.unit, value: scaled })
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
    for (const entry of acc.unitTotals.values()) {
      const formatted = formatNumber(entry.value)
      parts.push(entry.unitLabel ? `${formatted} ${entry.unitLabel}` : formatted)
    }
    if (acc.rawExtras.length) {
      parts.push(...Array.from(new Set(acc.rawExtras)))
    }

    const item: AggregatedIngredient = {
      key: acc.key,
      name: acc.name,
      category: acc.category,
      amountLabel: parts.join(' + '),
      recipeCount: acc.recipeCount,
    }

    const list = groups.get(acc.category) ?? []
    list.push(item)
    groups.set(acc.category, list)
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
