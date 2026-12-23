import { ref } from 'vue'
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

export interface ShoppingListRecord {
  id: string
  recipeEntryKeys: string[]
  /** Optionale abweichende Portionen pro Rezept-Eintrag (`${eventId}-${recipeId}`) */
  recipePortionOverrides: Record<string, number>
  checkedIngredientKeys: string[]
  createdAt: string
}

// TODO(backend): Platzhalter-Einkaufslisten später durch API ersetzen
const sharedShoppingLists = ref<ShoppingListRecord[]>([
  {
    id: 'shop-1',
    recipeEntryKeys: [
      'abendessen-d1-bolognese',
      'mittagessen-d2-linsencurry',
    ],
    recipePortionOverrides: {
      'mittagessen-d2-linsencurry': 20,
    },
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
    checkedIngredientKeys: [],
    createdAt: '2027-05-13',
  },
])

export function useShoppingLists() {
  function addShoppingList(payload: {
    recipeEntryKeys: string[]
    recipePortionOverrides: Record<string, number>
  }): ShoppingListRecord {
    const record: ShoppingListRecord = {
      id: `shop-${Date.now()}`,
      recipeEntryKeys: Array.from(new Set(payload.recipeEntryKeys)),
      recipePortionOverrides: { ...payload.recipePortionOverrides },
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

  return {
    shoppingLists: sharedShoppingLists,
    addShoppingList,
    updateShoppingList,
    deleteShoppingList,
    toggleIngredient,
    resetChecked,
  }
}
