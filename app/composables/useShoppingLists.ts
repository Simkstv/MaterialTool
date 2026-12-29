import { useScopedFeatureState } from '@/composables/useScopedFeatureState'
import type { PlanerDay } from '@/composables/useActionPlaner'
import type { RecipeOption } from '@/composables/useRecipes'

export interface PlannedRecipeEntry {
  key: string
  eventId: string
  mealTitle: string
  timeLabel: string
  startMinutes: number
  recipe: RecipeOption
}

export interface ShoppingDayGroup {
  day: PlanerDay
  entries: PlannedRecipeEntry[]
}

export interface CustomShoppingItem {
  id: string
  name: string
  amount: string
  category: string
}

export interface ShoppingListRecord {
  id: string
  recipeEntryKeys: string[]
  /** Optionale abweichende Portionen pro Rezept-Eintrag (`${eventId}-${recipeId}`) */
  recipePortionOverrides: Record<string, number>
  /** Manuell hinzugefügte Artikel ohne Rezeptbezug (z. B. Hygieneartikel, Getränke) */
  customItems: CustomShoppingItem[]
  /** Ausgeblendete Rezept-Zutaten (nur für diese Einkaufsliste, Rezepte bleiben unberührt) */
  hiddenIngredientKeys: string[]
  checkedIngredientKeys: string[]
  createdAt: string
}

// TODO(backend): Platzhalter-Einkaufslisten später durch API ersetzen
const INITIAL_SHOPPING_LISTS: ShoppingListRecord[] = [
  {
    id: 'shop-1',
    recipeEntryKeys: [
      'abendessen-d1-bolognese',
      'mittagessen-d2-linsencurry',
    ],
    recipePortionOverrides: {
      'mittagessen-d2-linsencurry': 20,
    },
    customItems: [],
    hiddenIngredientKeys: [],
    checkedIngredientKeys: ['zwiebeln (gelb, mittelgroß)', 'basmatireis'],
    createdAt: '2027-05-12',
  },
  {
    id: 'shop-2',
    recipeEntryKeys: [
      'mittagessen-d3-kartoffeln',
      'abendessen-d3-lagerdoener',
      'mittagessen-d4-bolognese',
    ],
    recipePortionOverrides: {},
    customItems: [],
    hiddenIngredientKeys: [],
    checkedIngredientKeys: [],
    createdAt: '2027-05-13',
  },
]

export function useShoppingLists(actionId?: string) {
  const sharedShoppingLists = useScopedFeatureState('shopping-lists',
    () => structuredClone(INITIAL_SHOPPING_LISTS), { action: true, actionId })

  function addShoppingList(payload: {
    recipeEntryKeys: string[]
    recipePortionOverrides: Record<string, number>
  }): ShoppingListRecord {
    const record: ShoppingListRecord = {
      id: `shop-${Date.now()}`,
      recipeEntryKeys: Array.from(new Set(payload.recipeEntryKeys)),
      recipePortionOverrides: { ...payload.recipePortionOverrides },
      customItems: [],
      hiddenIngredientKeys: [],
      checkedIngredientKeys: [],
      createdAt: new Date().toISOString().slice(0, 10),
    }
    sharedShoppingLists.value = [...sharedShoppingLists.value, record]
    return record
  }

  function updateShoppingList(
    id: string,
    payload: {
      recipeEntryKeys: string[]
      recipePortionOverrides: Record<string, number>
    },
  ) {
    sharedShoppingLists.value = sharedShoppingLists.value.map(list => (
      list.id === id
        ? {
            ...list,
            recipeEntryKeys: Array.from(new Set(payload.recipeEntryKeys)),
            recipePortionOverrides: { ...payload.recipePortionOverrides },
          }
        : list
    ))
  }

  function deleteShoppingList(id: string) {
    sharedShoppingLists.value = sharedShoppingLists.value.filter(list => list.id !== id)
  }

  function toggleIngredient(listId: string, ingredientKey: string, checked?: boolean) {
    sharedShoppingLists.value = sharedShoppingLists.value.map((list) => {
      if (list.id !== listId) return list
      const hasKey = list.checkedIngredientKeys.includes(ingredientKey)
      const shouldCheck = typeof checked === 'boolean' ? checked : !hasKey
      if (shouldCheck && !hasKey) {
        return {
          ...list,
          checkedIngredientKeys: [...list.checkedIngredientKeys, ingredientKey],
        }
      }
      if (!shouldCheck && hasKey) {
        return {
          ...list,
          checkedIngredientKeys: list.checkedIngredientKeys.filter(k => k !== ingredientKey),
        }
      }
      return list
    })
  }

  function resetChecked(listId: string) {
    sharedShoppingLists.value = sharedShoppingLists.value.map(list => (
      list.id === listId ? { ...list, checkedIngredientKeys: [] } : list
    ))
  }

  function addCustomItem(
    listId: string,
    payload: { name: string; amount?: string; category: string },
  ) {
    const name = payload.name.trim()
    if (!name) return
    const item: CustomShoppingItem = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      amount: payload.amount?.trim() ?? '',
      category: payload.category.trim() || 'Drogerie',
    }
    sharedShoppingLists.value = sharedShoppingLists.value.map(list => (
      list.id === listId
        ? { ...list, customItems: [...list.customItems, item] }
        : list
    ))
  }

  function removeCustomItem(listId: string, itemId: string) {
    const key = `custom:${itemId}`
    sharedShoppingLists.value = sharedShoppingLists.value.map(list => (
      list.id === listId
        ? {
            ...list,
            customItems: list.customItems.filter(item => item.id !== itemId),
            checkedIngredientKeys: list.checkedIngredientKeys.filter(k => k !== key),
          }
        : list
    ))
  }

  function restoreCustomItem(listId: string, item: CustomShoppingItem, wasChecked = false) {
    const key = `custom:${item.id}`
    sharedShoppingLists.value = sharedShoppingLists.value.map((list) => {
      if (list.id !== listId) return list
      const exists = list.customItems.some(existing => existing.id === item.id)
      const nextChecked = wasChecked && !list.checkedIngredientKeys.includes(key)
        ? [...list.checkedIngredientKeys, key]
        : list.checkedIngredientKeys
      return {
        ...list,
        customItems: exists ? list.customItems : [...list.customItems, item],
        checkedIngredientKeys: nextChecked,
      }
    })
  }

  function hideIngredient(listId: string, ingredientKey: string) {
    sharedShoppingLists.value = sharedShoppingLists.value.map((list) => {
      if (list.id !== listId) return list
      if (list.hiddenIngredientKeys.includes(ingredientKey)) return list
      return {
        ...list,
        hiddenIngredientKeys: [...list.hiddenIngredientKeys, ingredientKey],
        checkedIngredientKeys: list.checkedIngredientKeys.filter(k => k !== ingredientKey),
      }
    })
  }

  function unhideIngredient(listId: string, ingredientKey: string, wasChecked = false) {
    sharedShoppingLists.value = sharedShoppingLists.value.map((list) => {
      if (list.id !== listId) return list
      const nextChecked = wasChecked && !list.checkedIngredientKeys.includes(ingredientKey)
        ? [...list.checkedIngredientKeys, ingredientKey]
        : list.checkedIngredientKeys
      return {
        ...list,
        hiddenIngredientKeys: list.hiddenIngredientKeys.filter(k => k !== ingredientKey),
        checkedIngredientKeys: nextChecked,
      }
    })
  }

  return {
    shoppingLists: sharedShoppingLists,
    addShoppingList,
    updateShoppingList,
    deleteShoppingList,
    toggleIngredient,
    resetChecked,
    addCustomItem,
    removeCustomItem,
    restoreCustomItem,
    hideIngredient,
    unhideIngredient,
  }
}
