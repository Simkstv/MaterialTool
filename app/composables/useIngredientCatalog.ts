import { computed, onScopeDispose, watch } from 'vue'
import { toast } from 'vue-sonner'
import { useScopedFeatureState, useScopedFeatureStorage } from '@/composables/useScopedFeatureState'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { cookbookApi } from '@/services/cookbookApi'
import { isValidRealtimeId } from '@/lib/realtimeEvents'
import {
  cookbookErrorMessage,
  createCookbookReadSession,
  isValidBigIntId,
  validateCustomIngredientPayload,
} from '@/lib/cookbookApiModel'
import { matchesFuzzyQuery } from '@/lib/fuzzySearch'

export interface CatalogIngredient {
  id?: string
  name: string
  defaultUnit: string
  category: string
  defaultType: string
  aliases?: string[]
}

// Basis-Katalog; benutzerdefinierte Zutaten werden im Live-Modus über die Kochbuch-API geladen/gespeichert
const BASE_INGREDIENTS: CatalogIngredient[] = [
  // Obst, Gemüse & Kräuter
  { name: 'Zwiebeln', defaultUnit: 'kg', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Knoblauch', defaultUnit: 'Stk.', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Kartoffeln', defaultUnit: 'kg', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Karotten', defaultUnit: 'kg', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Tomaten', defaultUnit: 'kg', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Paprika', defaultUnit: 'Stk.', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Gurke', defaultUnit: 'Stk.', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Zucchini', defaultUnit: 'Stk.', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Äpfel', defaultUnit: 'kg', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Bananen', defaultUnit: 'kg', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Zitrone', defaultUnit: 'Stk.', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Petersilie', defaultUnit: 'Stk.', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Schnittlauch', defaultUnit: 'Stk.', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },

  // Brot / Gebäck
  { name: 'Brötchen', defaultUnit: 'Stk.', category: 'Brot / Gebäck', defaultType: 'Vegetarisch' },
  { name: 'Toastbrot', defaultUnit: 'Stk.', category: 'Brot / Gebäck', defaultType: 'Vegan' },
  { name: 'Vollkornbrot', defaultUnit: 'g', category: 'Brot / Gebäck', defaultType: 'Vegan' },
  { name: 'Baguette', defaultUnit: 'Stk.', category: 'Brot / Gebäck', defaultType: 'Vegan' },
  { name: 'Wraps / Fladenbrot', defaultUnit: 'Stk.', category: 'Brot / Gebäck', defaultType: 'Vegan' },

  // Milchprodukte, Käse, Eier & Co.
  { name: 'Milch', defaultUnit: 'l', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegetarisch' },
  { name: 'Hafermilch', defaultUnit: 'l', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegan' },
  { name: 'Butter', defaultUnit: 'g', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegetarisch' },
  { name: 'Margarine', defaultUnit: 'g', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegan' },
  { name: 'Gouda', defaultUnit: 'g', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegetarisch' },
  { name: 'Reibekäse', defaultUnit: 'g', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegetarisch' },
  { name: 'Feta', defaultUnit: 'g', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegetarisch' },
  { name: 'Quark', defaultUnit: 'g', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegetarisch' },
  { name: 'Joghurt', defaultUnit: 'g', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegetarisch' },
  { name: 'Sahne', defaultUnit: 'ml', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegetarisch' },
  { name: 'Eier', defaultUnit: 'Stk.', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegetarisch' },

  // Brotaufstriche & Co.
  { name: 'Marmelade', defaultUnit: 'g', category: 'Brotaufstriche & Co.', defaultType: 'Vegan' },
  { name: 'Honig', defaultUnit: 'g', category: 'Brotaufstriche & Co.', defaultType: 'Vegetarisch' },
  { name: 'Nuss-Nougat-Creme', defaultUnit: 'g', category: 'Brotaufstriche & Co.', defaultType: 'Vegetarisch' },
  { name: 'Frischkäse', defaultUnit: 'g', category: 'Brotaufstriche & Co.', defaultType: 'Vegetarisch' },
  { name: 'Hummus', defaultUnit: 'g', category: 'Brotaufstriche & Co.', defaultType: 'Vegan' },

  // Kaffee & Tee
  { name: 'Kaffee', defaultUnit: 'g', category: 'Kaffee & Tee', defaultType: 'Vegan' },
  { name: 'Kakaopulver', defaultUnit: 'g', category: 'Kaffee & Tee', defaultType: 'Vegan' },
  { name: 'Früchtetee', defaultUnit: 'Stk.', category: 'Kaffee & Tee', defaultType: 'Vegan' },
  { name: 'Pfefferminztee', defaultUnit: 'Stk.', category: 'Kaffee & Tee', defaultType: 'Vegan' },

  // Backzutaten
  { name: 'Mehl', defaultUnit: 'g', category: 'Backzutaten', defaultType: 'Vegan' },
  { name: 'Zucker', defaultUnit: 'g', category: 'Backzutaten', defaultType: 'Vegan' },
  { name: 'Backpulver', defaultUnit: 'Stk.', category: 'Backzutaten', defaultType: 'Vegan' },
  { name: 'Hefe', defaultUnit: 'Stk.', category: 'Backzutaten', defaultType: 'Vegan' },
  { name: 'Vanillezucker', defaultUnit: 'Stk.', category: 'Backzutaten', defaultType: 'Vegan' },

  // Nudeln, Reis & Co.
  { name: 'Spaghetti', defaultUnit: 'kg', category: 'Nudeln, Reis & Co.', defaultType: 'Vegan' },
  { name: 'Penne', defaultUnit: 'kg', category: 'Nudeln, Reis & Co.', defaultType: 'Vegan' },
  { name: 'Basmatireis', defaultUnit: 'kg', category: 'Nudeln, Reis & Co.', defaultType: 'Vegan' },
  { name: 'Couscous', defaultUnit: 'g', category: 'Nudeln, Reis & Co.', defaultType: 'Vegan' },
  { name: 'Rote Linsen', defaultUnit: 'g', category: 'Nudeln, Reis & Co.', defaultType: 'Vegan' },

  // Nüsse, Kerne & Trockenobst
  { name: 'Sonnenblumenkerne', defaultUnit: 'g', category: 'Nüsse, Kerne & Trockenobst', defaultType: 'Vegan' },
  { name: 'Cashewkerne', defaultUnit: 'g', category: 'Nüsse, Kerne & Trockenobst', defaultType: 'Vegan' },
  { name: 'Rosinen', defaultUnit: 'g', category: 'Nüsse, Kerne & Trockenobst', defaultType: 'Vegan' },

  // Konserven / Fertiggerichte
  { name: 'Passierte Tomaten', defaultUnit: 'ml', category: 'Konserven / Fertiggerichte', defaultType: 'Vegan', aliases: ['Tomaten passiert', 'Passata'] },
  { name: 'Gehackte Tomaten', defaultUnit: 'Dose', category: 'Konserven / Fertiggerichte', defaultType: 'Vegan', aliases: ['Tomaten stückig', 'Stückige Tomaten', 'Dosentomaten', 'Tomaten gehackt'] },
  { name: 'Tomaten stückig', defaultUnit: 'Dose', category: 'Konserven / Fertiggerichte', defaultType: 'Vegan', aliases: ['Stückige Tomaten', 'Gehackte Tomaten'] },
  { name: 'Kidneybohnen', defaultUnit: 'Dose', category: 'Konserven / Fertiggerichte', defaultType: 'Vegan' },
  { name: 'Mais', defaultUnit: 'Dose', category: 'Konserven / Fertiggerichte', defaultType: 'Vegan' },
  { name: 'Kichererbsen', defaultUnit: 'Dose', category: 'Konserven / Fertiggerichte', defaultType: 'Vegan' },
  { name: 'Kokosmilch', defaultUnit: 'Dose', category: 'Konserven / Fertiggerichte', defaultType: 'Vegan' },
  { name: 'Tomatenmark', defaultUnit: 'EL', category: 'Konserven / Fertiggerichte', defaultType: 'Vegan' },

  // Essig, Öl & Soßen
  { name: 'Olivenöl', defaultUnit: 'EL', category: 'Essig, Öl & Soßen', defaultType: 'Vegan' },
  { name: 'Sonnenblumenöl', defaultUnit: 'ml', category: 'Essig, Öl & Soßen', defaultType: 'Vegan' },
  { name: 'Essig', defaultUnit: 'EL', category: 'Essig, Öl & Soßen', defaultType: 'Vegan' },
  { name: 'Sojasoße', defaultUnit: 'EL', category: 'Essig, Öl & Soßen', defaultType: 'Vegan' },
  { name: 'Ketchup', defaultUnit: 'ml', category: 'Essig, Öl & Soßen', defaultType: 'Vegan' },
  { name: 'Senf', defaultUnit: 'TL', category: 'Essig, Öl & Soßen', defaultType: 'Vegan' },

  // Snack & Süßwaren
  { name: 'Schokolade', defaultUnit: 'g', category: 'Snack & Süßwaren', defaultType: 'Vegetarisch' },
  { name: 'Butterkekse', defaultUnit: 'g', category: 'Snack & Süßwaren', defaultType: 'Vegetarisch' },

  // Cerialien
  { name: 'Haferflocken', defaultUnit: 'g', category: 'Cerialien', defaultType: 'Vegan' },
  { name: 'Müsli', defaultUnit: 'g', category: 'Cerialien', defaultType: 'Vegan' },
  { name: 'Cornflakes', defaultUnit: 'g', category: 'Cerialien', defaultType: 'Vegan' },

  // Gewürze
  { name: 'Salz', defaultUnit: 'TL', category: 'Gewürze', defaultType: 'Vegan' },
  { name: 'Pfeffer', defaultUnit: 'TL', category: 'Gewürze', defaultType: 'Vegan' },
  { name: 'Paprikapulver', defaultUnit: 'TL', category: 'Gewürze', defaultType: 'Vegan' },
  { name: 'Currypulver', defaultUnit: 'TL', category: 'Gewürze', defaultType: 'Vegan' },
  { name: 'Oregano', defaultUnit: 'TL', category: 'Gewürze', defaultType: 'Vegan' },
  { name: 'Gemüsebrühe', defaultUnit: 'EL', category: 'Gewürze', defaultType: 'Vegan' },

  // Drogerie
  { name: 'Spülmittel', defaultUnit: 'ml', category: 'Drogerie', defaultType: 'Normal' },
  { name: 'Küchenrolle', defaultUnit: 'Stk.', category: 'Drogerie', defaultType: 'Normal' },
  { name: 'Müllbeutel', defaultUnit: 'Stk.', category: 'Drogerie', defaultType: 'Normal' },

  // Getränke
  { name: 'Apfelsaft', defaultUnit: 'l', category: 'Getränke', defaultType: 'Vegan' },
  { name: 'Mineralwasser', defaultUnit: 'Kästen', category: 'Getränke', defaultType: 'Vegan' },
  { name: 'Apfelschorle', defaultUnit: 'Kästen', category: 'Getränke', defaultType: 'Vegan' },
]

export function useIngredientCatalog() {
  const { user, activeOrganization, frontendOnly } = useCurrentUser()
  const { hasPermission } = usePermissions()
  const localCustomIngredients = useScopedFeatureStorage<CatalogIngredient[]>('ingredient-catalog', () => [])
  const remoteCustomIngredients = useScopedFeatureState<CatalogIngredient[]>('ingredient-catalog-remote', () => [])
  const catalogStatus = useScopedFeatureState<'idle' | 'loading' | 'ready' | 'error'>(
    'ingredient-catalog-status',
    () => (frontendOnly ? 'ready' : 'idle'),
  )
  const catalogError = useScopedFeatureState<string>('ingredient-catalog-error', () => '')
  const loadedOrgId = useScopedFeatureState<string | null>('ingredient-catalog-loaded-org', () => null)

  const customIngredients = computed<CatalogIngredient[]>({
    get: () => (frontendOnly ? localCustomIngredients.value : remoteCustomIngredients.value),
    set: (next) => {
      if (frontendOnly) {
        localCustomIngredients.value = next
      }
      else {
        remoteCustomIngredients.value = next
      }
    },
  })

  const getContext = () => {
    const userId = user.value.id
    const organizationId = activeOrganization.value?.id
    if (!userId || !organizationId || !isValidBigIntId(organizationId)) return null
    return { userId, organizationId }
  }

  const readSession = createCookbookReadSession(
    getContext,
    (organizationId, signal) => cookbookApi.getCustomIngredients(organizationId, signal),
    (state) => {
      catalogStatus.value = state.status
      catalogError.value = state.error
      if (state.status === 'ready' && state.data) {
        remoteCustomIngredients.value = state.data.ingredients.map(item => ({
          id: item.id,
          name: item.name,
          defaultUnit: item.defaultUnit,
          category: item.category,
          defaultType: item.defaultType,
        }))
        loadedOrgId.value = state.data.organizationId
      }
      else if (state.status === 'error') {
        remoteCustomIngredients.value = []
      }
    },
  )

  async function loadCustomIngredients(force = false) {
    if (frontendOnly) {
      catalogStatus.value = 'ready'
      return
    }
    const ctx = getContext()
    if (!ctx) {
      readSession.invalidate()
      remoteCustomIngredients.value = []
      loadedOrgId.value = null
      return
    }
    if (!force && loadedOrgId.value === ctx.organizationId && catalogStatus.value === 'ready') {
      return
    }
    await readSession.load({ silent: force && catalogStatus.value === 'ready' })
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
        if (event.type === 'cookbook.ingredient.changed') {
          void loadCustomIngredients(true)
        }
      },
      onReconnect() {
        if (getContext()) {
          void loadCustomIngredients(true)
        }
      },
    })
  }

  if (!frontendOnly && import.meta.client) {
    watch(
      () => [user.value.id, activeOrganization.value?.id] as const,
      ([, orgId]) => {
        if (orgId) {
          void loadCustomIngredients()
        }
        else {
          readSession.invalidate()
          remoteCustomIngredients.value = []
          loadedOrgId.value = null
        }
      },
      { immediate: true },
    )
    onScopeDispose(() => readSession.invalidate())
  }

  const catalog = computed<CatalogIngredient[]>(() => {
    const seen = new Set<string>()
    const merged: CatalogIngredient[] = []

    for (const item of [...customIngredients.value, ...BASE_INGREDIENTS]) {
      const key = item.name.trim().toLowerCase()
      if (!key || seen.has(key)) continue
      seen.add(key)
      merged.push(item)
    }

    return merged
  })

  function searchIngredients(query: string, limit = 8): CatalogIngredient[] {
    const q = query.trim()
    if (!q) {
      return catalog.value.slice(0, limit)
    }

    const qLower = q.toLowerCase()
    const fullMatches = catalog.value.filter(item =>
      matchesFuzzyQuery(q, [item.name, item.category, ...(item.aliases ?? [])]),
    )

    const tokens = q.split(/\s+/).filter(t => t.length >= 3)
    const partialMatches = tokens.length > 1
      ? catalog.value.filter(item =>
          !fullMatches.includes(item) &&
          tokens.some(token => matchesFuzzyQuery(token, [item.name, ...(item.aliases ?? [])])),
        )
      : []

    fullMatches.sort((a, b) => {
      const aName = a.name.toLowerCase()
      const bName = b.name.toLowerCase()
      const aStarts = aName.startsWith(qLower) ? 0 : (aName.includes(qLower) ? 1 : 2)
      const bStarts = bName.startsWith(qLower) ? 0 : (bName.includes(qLower) ? 1 : 2)
      if (aStarts !== bStarts) return aStarts - bStarts
      return aName.localeCompare(bName, 'de')
    })

    return [...fullMatches, ...partialMatches].slice(0, limit)
  }

  function learnIngredients(
    items: Array<{ name: string; unit: string; category: string; type: string }>,
  ) {
    // Learning is optional and may create only; it must never update managed entries.
    if (!frontendOnly && !hasPermission('Cookbook.create')) return
    const previousByKey = new Map(
      customIngredients.value.map(item => [item.name.trim().toLowerCase(), { ...item }]),
    )
    const next = [...customIngredients.value]
    const toPersist: Array<{ name: string; defaultUnit: string; category: string; defaultType: string }> = []

    for (const raw of items) {
      const trimmedName = raw.name.trim()
      if (!trimmedName) continue
      const key = trimmedName.toLowerCase()

      const entry: CatalogIngredient = {
        name: trimmedName,
        defaultUnit: raw.unit || 'Stk.',
        category: raw.category || '',
        defaultType: raw.type || '',
      }

      const existingIdx = next.findIndex(item => item.name.trim().toLowerCase() === key)
      if (existingIdx >= 0) {
        if (!frontendOnly) continue
        if (next[existingIdx]?.id) {
          entry.id = next[existingIdx]!.id
        }
        next.splice(existingIdx, 1)
      }
      next.unshift(entry)

      const payload = {
        name: entry.name,
        defaultUnit: entry.defaultUnit,
        category: entry.category,
        defaultType: entry.defaultType,
      }
      if (validateCustomIngredientPayload(payload)) {
        toPersist.push(payload)
      }
    }

    customIngredients.value = next.slice(0, 200)

    if (!frontendOnly && toPersist.length > 0) {
      const ctx = getContext()
      if (!ctx) return
      void (async () => {
        for (const payload of toPersist) {
          const key = payload.name.trim().toLowerCase()
          try {
            if (user.value.id !== ctx.userId || activeOrganization.value?.id !== ctx.organizationId) return
            const saved = await cookbookApi.upsertCustomIngredient(ctx.organizationId, { ...payload, mode: 'learn' })
            if (user.value.id !== ctx.userId || activeOrganization.value?.id !== ctx.organizationId) return
            const savedKey = saved.name.trim().toLowerCase()
            remoteCustomIngredients.value = [
              {
                id: saved.id,
                name: saved.name,
                defaultUnit: saved.defaultUnit,
                category: saved.category,
                defaultType: saved.defaultType,
              },
              ...remoteCustomIngredients.value.filter(item => item.name.trim().toLowerCase() !== savedKey),
            ].slice(0, 200)
          }
          catch (error) {
            if (user.value.id === ctx.userId && activeOrganization.value?.id === ctx.organizationId) {
              const errorMessage = cookbookErrorMessage(error)
              catalogError.value = errorMessage
              toast.error(errorMessage)
              const previous = previousByKey.get(key)
              const withoutFailed = remoteCustomIngredients.value.filter(
                item => item.name.trim().toLowerCase() !== key,
              )
              remoteCustomIngredients.value = previous
                ? [previous, ...withoutFailed].slice(0, 200)
                : withoutFailed
            }
          }
        }
      })()
    }
  }

  async function removeCustomIngredient(ingredientId: string): Promise<boolean> {
    if (frontendOnly) {
      localCustomIngredients.value = localCustomIngredients.value.filter(item => item.id !== ingredientId)
      return true
    }
    const ctx = getContext()
    if (!ctx || !isValidBigIntId(ingredientId)) return false
    try {
      await cookbookApi.deleteCustomIngredient(ctx.organizationId, ingredientId)
      if (user.value.id !== ctx.userId || activeOrganization.value?.id !== ctx.organizationId) return false
      remoteCustomIngredients.value = remoteCustomIngredients.value.filter(item => item.id !== ingredientId)
      return true
    }
    catch (error) {
      if (user.value.id === ctx.userId && activeOrganization.value?.id === ctx.organizationId) {
        const errorMessage = cookbookErrorMessage(error)
        catalogError.value = errorMessage
        toast.error(errorMessage)
      }
      return false
    }
  }

  return {
    catalog,
    catalogStatus,
    catalogError,
    loadCustomIngredients,
    searchIngredients,
    learnIngredients,
    removeCustomIngredient,
  }
}
