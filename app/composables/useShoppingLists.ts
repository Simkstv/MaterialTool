import { computed, onScopeDispose, watch } from 'vue'
import { toast } from 'vue-sonner'
import { useScopedFeatureState } from '@/composables/useScopedFeatureState'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { cookbookApi } from '@/services/cookbookApi'
import { isValidRealtimeId } from '@/lib/realtimeEvents'
import {
  cookbookErrorMessage,
  createCookbookReadSession,
  isValidActionKey,
  isValidBigIntId,
  validateShoppingListWritePayload,
  type ApiShoppingListDto,
  type ShoppingListWritePayload,
} from '@/lib/cookbookApiModel'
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
  actionKey?: string
  revision?: number
  itemIdsByKey?: Record<string, string>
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

// Nur für den frontendOnly-Entwicklungsmodus ohne Backend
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

function mapApiShoppingListToRecord(dto: ApiShoppingListDto): ShoppingListRecord {
  const customItems: CustomShoppingItem[] = []
  const checkedIngredientKeys: string[] = []
  const itemIdsByKey: Record<string, string> = {}

  for (const item of dto.items) {
    itemIdsByKey[item.itemKey] = item.id
    if (item.isCustom) {
      const customId = item.itemKey.startsWith('custom:')
        ? item.itemKey.slice('custom:'.length)
        : item.itemKey
      customItems.push({
        id: customId,
        name: item.name,
        amount: item.amount,
        category: item.category,
      })
    }
    if (item.isChecked) {
      checkedIngredientKeys.push(item.itemKey)
    }
  }

  return {
    id: dto.id,
    actionKey: dto.actionKey,
    revision: dto.revision,
    itemIdsByKey,
    recipeEntryKeys: [...dto.recipeEntryKeys],
    recipePortionOverrides: { ...dto.recipePortionOverrides },
    customItems,
    hiddenIngredientKeys: [...dto.hiddenIngredientKeys],
    checkedIngredientKeys,
    createdAt: dto.createdAt.slice(0, 10),
  }
}

function buildShoppingListWritePayload(
  list: ShoppingListRecord,
  actionKey: string,
  updating: boolean,
): ShoppingListWritePayload {
  const checkedSet = new Set(list.checkedIngredientKeys)
  const payload: ShoppingListWritePayload = {
    actionKey,
    recipeEntryKeys: Array.from(new Set(list.recipeEntryKeys)),
    recipePortionOverrides: { ...list.recipePortionOverrides },
    hiddenIngredientKeys: Array.from(new Set(list.hiddenIngredientKeys)),
    customItems: list.customItems.map((item) => {
      const itemKey = `custom:${item.id}`
      return {
        itemKey,
        name: item.name.trim(),
        amount: item.amount.trim(),
        category: item.category.trim() || 'Drogerie',
        isChecked: checkedSet.has(itemKey),
      }
    }),
    checkedIngredientKeys: Array.from(checkedSet),
    ...(updating ? { revision: list.revision } : {}),
  }
  if (!validateShoppingListWritePayload(payload, updating)) {
    throw new Error('Bitte prüfe die Einkaufslistendaten vor dem Speichern.')
  }
  return payload
}

function isConflictError(error: unknown): boolean {
  const failure = error as { statusCode?: number; status?: number } | null
  return (failure?.statusCode ?? failure?.status) === 409
}

export function useShoppingLists(actionId?: string) {
  const { user, activeOrganization, frontendOnly } = useCurrentUser()
  const route = useRoute()

  const resolveActionKey = (): string | null => {
    const raw = actionId ?? (
      route.path.startsWith('/actions/') && typeof route.params.id === 'string'
        ? route.params.id
        : null
    )
    if (!raw || !isValidActionKey(raw)) return null
    return raw.trim()
  }

  const sharedShoppingLists = useScopedFeatureState<ShoppingListRecord[]>(
    'shopping-lists',
    () => (frontendOnly ? structuredClone(INITIAL_SHOPPING_LISTS) : []),
    { action: true, actionId },
  )
  const shoppingListsStatus = useScopedFeatureState<'idle' | 'loading' | 'ready' | 'error'>(
    'shopping-lists-status',
    () => (frontendOnly ? 'ready' : 'idle'),
    { action: true, actionId },
  )
  const shoppingListsError = useScopedFeatureState<string>(
    'shopping-lists-error',
    () => '',
    { action: true, actionId },
  )
  const loadedScope = useScopedFeatureState<string | null>(
    'shopping-lists-loaded-scope',
    () => null,
    { action: true, actionId },
  )

  const getContext = () => {
    const userId = user.value.id
    const organizationId = activeOrganization.value?.id
    if (!userId || !organizationId || !isValidBigIntId(organizationId)) return null
    return { userId, organizationId }
  }

  const readSession = createCookbookReadSession(
    getContext,
    async (organizationId, signal) => {
      const actionKey = resolveActionKey()
      if (!actionKey) {
        return { organizationId, shoppingLists: [] }
      }
      return await cookbookApi.getShoppingLists(organizationId, actionKey, signal)
    },
    (state) => {
      shoppingListsStatus.value = state.status
      shoppingListsError.value = state.error
      if (state.status === 'ready' && state.data) {
        sharedShoppingLists.value = state.data.shoppingLists.map(mapApiShoppingListToRecord)
        loadedScope.value = `${state.data.organizationId}:${resolveActionKey() ?? ''}`
      }
      else if (state.status === 'error') {
        sharedShoppingLists.value = []
      }
    },
  )

  async function loadShoppingLists(force = false) {
    if (frontendOnly) {
      shoppingListsStatus.value = 'ready'
      return
    }
    const ctx = getContext()
    const actionKey = resolveActionKey()
    if (!ctx || !actionKey) {
      readSession.invalidate()
      sharedShoppingLists.value = []
      loadedScope.value = null
      return
    }
    const scopeKey = `${ctx.organizationId}:${actionKey}`
    if (!force && loadedScope.value === scopeKey && shoppingListsStatus.value === 'ready') {
      return
    }
    await readSession.load({ silent: force && shoppingListsStatus.value === 'ready' })
  }

  const realtimeTarget = computed(() => {
    if (frontendOnly) return null
    const ctx = getContext()
    if (!ctx || !isValidRealtimeId(ctx.organizationId)) return null
    return { organizationId: ctx.organizationId }
  })

  if (!frontendOnly && import.meta.client) {
    useRealtimeEvents({
      target: realtimeTarget,
      onEvent(event) {
        const actionKey = resolveActionKey()
        if (!actionKey) return
        if (event.type === 'cookbook.shopping.changed') {
          if (!event.actionId || event.actionId === actionKey) {
            void loadShoppingLists(true)
          }
        }
        else if (event.type === 'cookbook.recipe.changed') {
          void loadShoppingLists(true)
        }
      },
      onReconnect() {
        if (getContext() && resolveActionKey()) {
          void loadShoppingLists(true)
        }
      },
    })
  }

  if (!frontendOnly && import.meta.client) {
    watch(
      () => [user.value.id, activeOrganization.value?.id, resolveActionKey()] as const,
      ([, orgId, actionKey]) => {
        if (orgId && actionKey) {
          void loadShoppingLists()
        }
        else {
          readSession.invalidate()
          sharedShoppingLists.value = []
          loadedScope.value = null
        }
      },
      { immediate: true },
    )
    onScopeDispose(() => readSession.invalidate())
  }

  // Serialize writes per list so rapid updates always advance the server revision cleanly.
  const writeQueues = new Map<string, Promise<void>>()
  function enqueueWrite(listId: string, operation: () => Promise<void>) {
    const previous = writeQueues.get(listId) ?? Promise.resolve()
    const next = previous.catch(() => undefined).then(operation)
    writeQueues.set(listId, next)
    void next.finally(() => {
      if (writeQueues.get(listId) === next) {
        writeQueues.delete(listId)
      }
    })
  }

  function cloneListRecord(list: ShoppingListRecord): ShoppingListRecord {
    return {
      ...list,
      ...(list.itemIdsByKey ? { itemIdsByKey: { ...list.itemIdsByKey } } : {}),
      recipeEntryKeys: [...list.recipeEntryKeys],
      recipePortionOverrides: { ...list.recipePortionOverrides },
      customItems: list.customItems.map(item => ({ ...item })),
      hiddenIngredientKeys: [...list.hiddenIngredientKeys],
      checkedIngredientKeys: [...list.checkedIngredientKeys],
    }
  }

  function snapshotList(listId: string): ShoppingListRecord | undefined {
    const found = sharedShoppingLists.value.find(l => l.id === listId)
    return found ? cloneListRecord(found) : undefined
  }

  function restoreListSnapshot(snapshot: ShoppingListRecord) {
    const exists = sharedShoppingLists.value.some(list => list.id === snapshot.id)
    if (!exists) return
    sharedShoppingLists.value = sharedShoppingLists.value.map(list => (
      list.id === snapshot.id ? snapshot : list
    ))
  }

  function restoreCheckedKey(listId: string, ingredientKey: string, wasChecked: boolean) {
    sharedShoppingLists.value = sharedShoppingLists.value.map((list) => {
      if (list.id !== listId) return list
      const hasKey = list.checkedIngredientKeys.includes(ingredientKey)
      if (wasChecked && !hasKey) {
        return { ...list, checkedIngredientKeys: [...list.checkedIngredientKeys, ingredientKey] }
      }
      if (!wasChecked && hasKey) {
        return { ...list, checkedIngredientKeys: list.checkedIngredientKeys.filter(k => k !== ingredientKey) }
      }
      return list
    })
  }

  function replaceListRecord(targetId: string, saved: ApiShoppingListDto) {
    const mapped = mapApiShoppingListToRecord(saved)
    sharedShoppingLists.value = sharedShoppingLists.value.map(list => (
      list.id === targetId ? mapped : list
    ))
  }

  function persistFullList(listId: string, snapshot?: ShoppingListRecord) {
    if (frontendOnly) return
    const ctx = getContext()
    const actionKey = resolveActionKey()
    if (!ctx || !actionKey) return

    enqueueWrite(listId, async () => {
      const current = sharedShoppingLists.value.find(l => l.id === listId)
      if (!current || !isValidBigIntId(current.id) || !current.revision) return
      shoppingListsError.value = ''
      try {
        const payload = buildShoppingListWritePayload(current, current.actionKey ?? actionKey, true)
        const saved = await cookbookApi.updateShoppingList(ctx.organizationId, current.id, payload)
        if (activeOrganization.value?.id !== ctx.organizationId) return
        replaceListRecord(current.id, saved)
      }
      catch (error) {
        if (activeOrganization.value?.id !== ctx.organizationId) return
        const errorMessage = cookbookErrorMessage(error)
        shoppingListsError.value = errorMessage
        toast.error(errorMessage)
        if (snapshot) {
          restoreListSnapshot(snapshot)
        }
        if (isConflictError(error)) {
          await loadShoppingLists(true)
        }
      }
    })
  }

  function addShoppingList(payload: {
    recipeEntryKeys: string[]
    recipePortionOverrides: Record<string, number>
  }): ShoppingListRecord {
    const actionKey = resolveActionKey() ?? undefined
    const record: ShoppingListRecord = {
      id: `shop-${Date.now()}`,
      actionKey,
      recipeEntryKeys: Array.from(new Set(payload.recipeEntryKeys)),
      recipePortionOverrides: { ...payload.recipePortionOverrides },
      customItems: [],
      hiddenIngredientKeys: [],
      checkedIngredientKeys: [],
      createdAt: new Date().toISOString().slice(0, 10),
    }

    if (!frontendOnly) {
      const ctx = getContext()
      if (!ctx || !actionKey) {
        const errorMessage = 'Einkaufsliste konnte ohne aktive Aktion oder Organisation nicht gespeichert werden.'
        shoppingListsError.value = errorMessage
        toast.error(errorMessage)
        return record
      }
      sharedShoppingLists.value = [...sharedShoppingLists.value, record]
      const tempId = record.id
      enqueueWrite(tempId, async () => {
        shoppingListsError.value = ''
        try {
          const writePayload = buildShoppingListWritePayload(record, actionKey, false)
          const saved = await cookbookApi.createShoppingList(ctx.organizationId, writePayload)
          if (activeOrganization.value?.id !== ctx.organizationId) return
          replaceListRecord(tempId, saved)
        }
        catch (error) {
          if (activeOrganization.value?.id !== ctx.organizationId) return
          sharedShoppingLists.value = sharedShoppingLists.value.filter(list => list.id !== tempId)
          const errorMessage = cookbookErrorMessage(error)
          shoppingListsError.value = errorMessage
          toast.error(errorMessage)
        }
      })
      return record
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
    const snapshot = snapshotList(id)
    sharedShoppingLists.value = sharedShoppingLists.value.map(list => (
      list.id === id
        ? {
            ...list,
            recipeEntryKeys: Array.from(new Set(payload.recipeEntryKeys)),
            recipePortionOverrides: { ...payload.recipePortionOverrides },
          }
        : list
    ))
    persistFullList(id, snapshot)
  }

  function deleteShoppingList(id: string) {
    const existingIndex = sharedShoppingLists.value.findIndex(list => list.id === id)
    const existing = existingIndex >= 0 ? cloneListRecord(sharedShoppingLists.value[existingIndex]!) : undefined
    sharedShoppingLists.value = sharedShoppingLists.value.filter(list => list.id !== id)

    if (frontendOnly || !existing || !isValidBigIntId(existing.id) || !existing.revision) return
    const ctx = getContext()
    if (!ctx) return

    enqueueWrite(id, async () => {
      shoppingListsError.value = ''
      try {
        await cookbookApi.archiveShoppingList(ctx.organizationId, existing.id, existing.revision!)
      }
      catch (error) {
        if (activeOrganization.value?.id !== ctx.organizationId) return
        const errorMessage = cookbookErrorMessage(error)
        shoppingListsError.value = errorMessage
        toast.error(errorMessage)
        if (!sharedShoppingLists.value.some(list => list.id === existing.id)) {
          const next = [...sharedShoppingLists.value]
          next.splice(Math.min(Math.max(existingIndex, 0), next.length), 0, existing)
          sharedShoppingLists.value = next
        }
        await loadShoppingLists(true)
      }
    })
  }

  function toggleIngredient(listId: string, ingredientKey: string, checked?: boolean) {
    let targetChecked = false
    let changed = false

    sharedShoppingLists.value = sharedShoppingLists.value.map((list) => {
      if (list.id !== listId) return list
      const hasKey = list.checkedIngredientKeys.includes(ingredientKey)
      const shouldCheck = typeof checked === 'boolean' ? checked : !hasKey
      targetChecked = shouldCheck
      if (shouldCheck && !hasKey) {
        changed = true
        return {
          ...list,
          checkedIngredientKeys: [...list.checkedIngredientKeys, ingredientKey],
        }
      }
      if (!shouldCheck && hasKey) {
        changed = true
        return {
          ...list,
          checkedIngredientKeys: list.checkedIngredientKeys.filter(k => k !== ingredientKey),
        }
      }
      return list
    })

    if (frontendOnly || !changed) return
    const ctx = getContext()
    if (!ctx) return
    const previousChecked = !targetChecked

    enqueueWrite(listId, async () => {
      const current = sharedShoppingLists.value.find(l => l.id === listId)
      if (!current || !isValidBigIntId(current.id) || !current.revision) return
      shoppingListsError.value = ''
      try {
        const knownItemId = current.itemIdsByKey?.[ingredientKey]
        const saved = knownItemId && isValidBigIntId(knownItemId)
          ? await cookbookApi.setShoppingItemChecked(ctx.organizationId, current.id, knownItemId, {
              isChecked: targetChecked,
              revision: current.revision,
            })
          : await cookbookApi.setShoppingItemChecked(ctx.organizationId, current.id, 'key', {
              isChecked: targetChecked,
              revision: current.revision,
              itemKey: ingredientKey,
            })
        if (activeOrganization.value?.id !== ctx.organizationId) return
        replaceListRecord(current.id, saved)
      }
      catch (error) {
        if (activeOrganization.value?.id !== ctx.organizationId) return
        const errorMessage = cookbookErrorMessage(error)
        shoppingListsError.value = errorMessage
        toast.error(errorMessage)
        restoreCheckedKey(listId, ingredientKey, previousChecked)
        if (isConflictError(error)) {
          await loadShoppingLists(true)
        }
      }
    })
  }

  function resetChecked(listId: string) {
    const snapshot = snapshotList(listId)
    sharedShoppingLists.value = sharedShoppingLists.value.map(list => (
      list.id === listId ? { ...list, checkedIngredientKeys: [] } : list
    ))
    persistFullList(listId, snapshot)
  }

  function addCustomItem(
    listId: string,
    payload: { name: string; amount?: string; category: string },
  ) {
    const name = payload.name.trim()
    if (!name) return
    const snapshot = snapshotList(listId)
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
    persistFullList(listId, snapshot)
  }

  function removeCustomItem(listId: string, itemId: string) {
    const snapshot = snapshotList(listId)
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
    persistFullList(listId, snapshot)
  }

  function restoreCustomItem(listId: string, item: CustomShoppingItem, wasChecked = false) {
    const snapshot = snapshotList(listId)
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
    persistFullList(listId, snapshot)
  }

  function hideIngredient(listId: string, ingredientKey: string) {
    const snapshot = snapshotList(listId)
    sharedShoppingLists.value = sharedShoppingLists.value.map((list) => {
      if (list.id !== listId) return list
      if (list.hiddenIngredientKeys.includes(ingredientKey)) return list
      return {
        ...list,
        hiddenIngredientKeys: [...list.hiddenIngredientKeys, ingredientKey],
        checkedIngredientKeys: list.checkedIngredientKeys.filter(k => k !== ingredientKey),
      }
    })
    persistFullList(listId, snapshot)
  }

  function unhideIngredient(listId: string, ingredientKey: string, wasChecked = false) {
    const snapshot = snapshotList(listId)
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
    persistFullList(listId, snapshot)
  }

  return {
    shoppingLists: sharedShoppingLists,
    shoppingListsStatus,
    shoppingListsError,
    loadShoppingLists,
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
