import {
  assertActionKey,
  cookbookPaths,
  mapCustomIngredientDto,
  mapCustomIngredientList,
  mapRecipeDto,
  mapRecipeList,
  mapRecipeUsageList,
  mapShoppingListCollection,
  mapShoppingListDto,
  mapShoppingQuickAccess,
  type ApiCustomIngredientDto,
  type ApiCustomIngredientListDto,
  type ApiRecipeDto,
  type ApiRecipeListDto,
  type ApiRecipeUsageListDto,
  type ApiShoppingListCollectionDto,
  type ApiShoppingListDto,
  type ApiShoppingQuickAccessDto,
  type CustomIngredientWritePayload,
  type RecipeWritePayload,
  type ShoppingItemCheckedPayload,
  type ShoppingListWritePayload,
} from '@/lib/cookbookApiModel'
import { realtimeClientHeaders } from '@/lib/realtimeEvents'

const options = {
  credentials: 'same-origin',
  cache: 'no-store',
  retry: 0,
  timeout: 30_000,
} as const

function mutationOptions() {
  return { ...options, headers: realtimeClientHeaders() }
}

export const cookbookApi = {
  async getRecipes(organizationId: string, signal?: AbortSignal): Promise<ApiRecipeListDto> {
    const raw = await $fetch<unknown>(cookbookPaths(organizationId).recipes, { ...options, signal })
    return mapRecipeList(raw, organizationId)
  },

  async createRecipe(organizationId: string, payload: RecipeWritePayload): Promise<ApiRecipeDto> {
    const raw = await $fetch<unknown>(cookbookPaths(organizationId).recipes, {
      ...mutationOptions(),
      method: 'POST',
      body: payload,
    })
    return mapRecipeDto(raw, organizationId)
  },

  async createPlannerCopy(organizationId: string, recipeId: string, payload: RecipeWritePayload): Promise<ApiRecipeDto> {
    const raw = await $fetch<unknown>(cookbookPaths(organizationId).recipePlannerCopies(recipeId), {
      ...mutationOptions(),
      method: 'POST',
      body: payload,
    })
    return mapRecipeDto(raw, organizationId)
  },

  async updateRecipe(organizationId: string, recipeId: string, payload: RecipeWritePayload): Promise<ApiRecipeDto> {
    const raw = await $fetch<unknown>(cookbookPaths(organizationId).recipe(recipeId), {
      ...mutationOptions(),
      method: 'PUT',
      body: payload,
    })
    return mapRecipeDto(raw, organizationId)
  },

  async archiveRecipe(organizationId: string, recipeId: string, revision: number): Promise<void> {
    await $fetch(cookbookPaths(organizationId).recipe(recipeId), {
      ...mutationOptions(),
      method: 'DELETE',
      query: { revision },
    })
  },

  async getRecipeUsage(organizationId: string, recipeId: string, signal?: AbortSignal): Promise<ApiRecipeUsageListDto> {
    const raw = await $fetch<unknown>(cookbookPaths(organizationId).recipeUsage(recipeId), { ...options, signal })
    return mapRecipeUsageList(raw, organizationId, recipeId)
  },

  async getCustomIngredients(organizationId: string, signal?: AbortSignal): Promise<ApiCustomIngredientListDto> {
    const raw = await $fetch<unknown>(cookbookPaths(organizationId).customIngredients, { ...options, signal })
    return mapCustomIngredientList(raw, organizationId)
  },

  async upsertCustomIngredient(
    organizationId: string,
    payload: CustomIngredientWritePayload,
  ): Promise<ApiCustomIngredientDto> {
    const raw = await $fetch<unknown>(cookbookPaths(organizationId).customIngredients, {
      ...mutationOptions(),
      method: 'POST',
      body: payload,
    })
    return mapCustomIngredientDto(raw, organizationId)
  },

  async deleteCustomIngredient(organizationId: string, ingredientId: string, expectedUpdatedAt?: string): Promise<void> {
    await $fetch(cookbookPaths(organizationId).customIngredient(ingredientId), {
      ...mutationOptions(),
      method: 'DELETE', query: expectedUpdatedAt ? { expectedUpdatedAt } : undefined,
    })
  },

  async getShoppingLists(
    organizationId: string,
    actionKey?: string,
    signal?: AbortSignal,
  ): Promise<ApiShoppingListCollectionDto> {
    const query = actionKey ? { actionKey: assertActionKey(actionKey) } : undefined
    const raw = await $fetch<unknown>(cookbookPaths(organizationId).shoppingLists, {
      ...options,
      query,
      signal,
    })
    return mapShoppingListCollection(raw, organizationId)
  },

  async createShoppingList(
    organizationId: string,
    payload: ShoppingListWritePayload,
  ): Promise<ApiShoppingListDto> {
    const raw = await $fetch<unknown>(cookbookPaths(organizationId).shoppingLists, {
      ...mutationOptions(),
      method: 'POST',
      body: payload,
    })
    return mapShoppingListDto(raw, organizationId)
  },

  async updateShoppingList(
    organizationId: string,
    listId: string,
    payload: ShoppingListWritePayload,
  ): Promise<ApiShoppingListDto> {
    const raw = await $fetch<unknown>(cookbookPaths(organizationId).shoppingList(listId), {
      ...mutationOptions(),
      method: 'PUT',
      body: payload,
    })
    return mapShoppingListDto(raw, organizationId)
  },

  async archiveShoppingList(organizationId: string, listId: string, revision: number): Promise<void> {
    await $fetch(cookbookPaths(organizationId).shoppingList(listId), {
      ...mutationOptions(),
      method: 'DELETE',
      query: { revision },
    })
  },

  async setShoppingItemChecked(
    organizationId: string,
    listId: string,
    itemId: string,
    payload: ShoppingItemCheckedPayload,
  ): Promise<ApiShoppingListDto> {
    const raw = await $fetch<unknown>(cookbookPaths(organizationId).shoppingItemChecked(listId, itemId), {
      ...mutationOptions(),
      method: 'PATCH',
      body: payload,
    })
    return mapShoppingListDto(raw, organizationId)
  },

  async getShoppingQuickAccess(organizationId: string, signal?: AbortSignal): Promise<ApiShoppingQuickAccessDto> {
    const raw = await $fetch<unknown>(cookbookPaths(organizationId).shoppingQuickAccess, { ...options, signal })
    return mapShoppingQuickAccess(raw, organizationId)
  },
}
