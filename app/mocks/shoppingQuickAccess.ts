import type { ShoppingListRecord } from '@/composables/useShoppingLists'
import type { ApiShoppingQuickAccessActionDto } from '@/lib/cookbookApiModel'
import { berlinCalendarDate } from '@/lib/format'
import { INITIAL_RECIPES } from '@/mocks/recipes'

const DAY_MS = 86_400_000

function demoDate(offsetDays: number): string {
  return new Date(berlinCalendarDate().getTime() + offsetDays * DAY_MS).toISOString().slice(0, 10)
}

/** Demo ohne Backend: das Sommerlager läuft heute an, damit der Schnellzugriff sichtbar ist. */
export function buildDemoShoppingActions(lists: ShoppingListRecord[]): ApiShoppingQuickAccessActionDto[] {
  const organizationId = 'demo'
  const keys = new Set(lists.flatMap(list => list.recipeEntryKeys))

  return [{
    id: 'sommerlager-2027',
    organizationId,
    title: 'Sommerlager 2027',
    startDate: demoDate(0),
    endDate: demoDate(13),
    recipeEntries: [...keys].flatMap((key) => {
      // Demo-Schlüssel: `{mahlzeit}-d{tag}-{rezept}`
      const match = /-d(\d+)-(.+)$/.exec(key)
      const recipe = INITIAL_RECIPES.find(item => item.id === match?.[2])
      if (!match || !recipe) return []
      return [{
        key,
        date: demoDate(Number(match[1]) - 1),
        recipe: {
          id: recipe.id,
          name: recipe.name,
          portions: recipe.portions,
          ingredients: recipe.ingredients.map(item => ({ ...item, type: item.type ?? null })),
        },
      }]
    }),
    lists: lists.map((list) => {
      const checked = new Set(list.checkedIngredientKeys)
      const customItems = list.customItems.map(item => ({ ...item, itemKey: `custom:${item.id}`, isCustom: true }))
      const customKeys = new Set(customItems.map(item => item.itemKey))
      const checkedItems = list.checkedIngredientKeys
        .filter(key => !customKeys.has(key))
        .map(key => ({ id: key, itemKey: key, isCustom: false, name: key, amount: '', category: '' }))
      return {
        id: list.id,
        organizationId,
        actionKey: 'sommerlager-2027',
        recipeEntryKeys: list.recipeEntryKeys,
        recipePortionOverrides: list.recipePortionOverrides,
        hiddenIngredientKeys: list.hiddenIngredientKeys,
        items: [...customItems, ...checkedItems].map((item, position) => ({
          ...item,
          position,
          isChecked: checked.has(item.itemKey),
        })),
        revision: 1,
        createdAt: list.createdAt,
        updatedAt: list.createdAt,
      }
    }),
  }]
}
