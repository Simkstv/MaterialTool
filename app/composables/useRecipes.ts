import { computed, onScopeDispose, watch } from 'vue'
import { toast } from 'vue-sonner'
import { useScopedFeatureState } from '@/composables/useScopedFeatureState'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useDashboardDemoSync } from '@/composables/useDashboardDemoSync'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { cookbookApi } from '@/services/cookbookApi'
import { isValidRealtimeId } from '@/lib/realtimeEvents'
import {
  assertBigIntId,
  cookbookErrorMessage,
  createCookbookReadSession,
  fileToValidatedImageDataUrl,
  isValidBigIntId,
  validateRecipeImageDataUrl,
  validateRecipeWritePayload,
  type ApiRecipeCategory,
  type ApiRecipeDietForm,
  type ApiRecipeDto,
  type RecipeWritePayload,
} from '@/lib/cookbookApiModel'

export const RECIPE_CATEGORIES = [
  'Frühstück',
  'Vorspeise',
  'Hauptgericht',
  'Beilage',
  'Dessert',
  'Snack',
] as const

export type RecipeCategory = (typeof RECIPE_CATEGORIES)[number]

export const RECIPE_DIET_FORMS = [
  'Vegan',
  'Vegetarisch',
  'Mit Fleisch',
  'Mit Fisch',
] as const

export type RecipeDietForm = (typeof RECIPE_DIET_FORMS)[number]

export const DEFAULT_RECIPE_TAGS = [
  'Laktosefrei',
  'Glutenfrei',
] as const

export interface RecipeArchiveEntry {
  id: string
  eventName: string
  dateLabel: string
  portions: number
}

export interface RecipeIngredientSummary {
  name: string
  amount: string
  category: string
  type?: string
}

export interface RecipeStepSegment {
  text?: string
  chip?: string
}

export interface RecipeStepSummary {
  title: string
  ingredientCount: number
  lines: RecipeStepSegment[][]
}

export interface RecipeOption {
  id: string
  name: string
  category: RecipeCategory
  dietForm: RecipeDietForm
  tags: string[]
  diet: string
  imageUrl?: string
  portions: number
  revision?: number
  /** Das Original darf nur bearbeiten, wer es erstellt hat. Im Planer sind Anpassungen trotzdem möglich. */
  readOnly?: boolean
  /** Gesetzt bei einer im Planer angepassten Kopie: ID des Originals. */
  plannerSourceId?: string
  createdByName?: string
  ingredients: RecipeIngredientSummary[]
  steps: RecipeStepSummary[]
  usageHistory?: RecipeArchiveEntry[]
}

const pendingRecipeImageFiles = new WeakMap<RecipeOption, File>()
const pendingRecipeRemoveImage = new WeakMap<RecipeOption, boolean>()

export interface RecipeModalSavePayload {
  name: string
  category?: string
  dietForm?: string
  tags: string[]
  portions?: number
  image?: File | null
  removeImage?: boolean
  ingredients?: Array<{
    name: string
    amount: number | undefined
    unit?: string
    category?: string
    type?: string
  }>
  steps?: Array<{
    title: string
    segments: Array<
      | { id: string; type: 'text'; text: string }
      | { id: string; type: 'ingredient'; ingredientIndex: number; amount: number }
    >
  }>
}

function formatRecipeAmount(amount: number | undefined, unit: string): string {
  const num = Number.isFinite(amount) ? Number(amount) : 0
  const formatted = num % 1 === 0
    ? String(num)
    : num.toLocaleString('de-DE', { maximumFractionDigits: 2 })
  return [formatted, unit.trim()].filter(Boolean).join(' ')
}

function resolveRecipeCategory(raw?: string): RecipeCategory {
  if (raw && (RECIPE_CATEGORIES as readonly string[]).includes(raw)) {
    return raw as RecipeCategory
  }
  return 'Hauptgericht'
}

function resolveRecipeDietForm(raw?: string): RecipeDietForm {
  if (raw && (RECIPE_DIET_FORMS as readonly string[]).includes(raw)) {
    return raw as RecipeDietForm
  }
  return 'Vegetarisch'
}

export function createRecipeFromModalData(
  data: RecipeModalSavePayload,
  existing?: RecipeOption,
): RecipeOption {
  const rawIngredients = data.ingredients ?? []
  const mappedIngredients: RecipeIngredientSummary[] = rawIngredients
    .filter(item => item.name.trim().length > 0)
    .map(item => ({
      name: item.name.trim(),
      amount: formatRecipeAmount(item.amount, item.unit ?? ''),
      category: item.category?.trim() || 'Sonstiges',
      ...(item.type?.trim() ? { type: item.type.trim() } : {}),
    }))

  const mappedSteps: RecipeStepSummary[] = (data.steps ?? [])
    .map((step, stepIndex) => {
      const lines: RecipeStepSegment[][] = [[]]
      let ingredientCount = 0

      for (const seg of step.segments ?? []) {
        if (seg.type === 'ingredient') {
          const refIng = rawIngredients[seg.ingredientIndex]
          if (!refIng || !refIng.name.trim()) continue
          const chipLabel = `${formatRecipeAmount(seg.amount, refIng.unit ?? '')} ${refIng.name.trim()}`.trim()
          lines[lines.length - 1]!.push({ chip: chipLabel })
          ingredientCount += 1
        }
        else if (seg.type === 'text' && seg.text) {
          const parts = seg.text.split(/\r?\n/)
          parts.forEach((part, partIdx) => {
            if (partIdx > 0) lines.push([])
            const cleaned = part.trim()
            if (cleaned) lines[lines.length - 1]!.push({ text: cleaned })
          })
        }
      }

      const nonEmptyLines = lines.filter(line => line.length > 0)
      return {
        title: step.title?.trim() || `Schritt ${stepIndex + 1}`,
        ingredientCount,
        lines: nonEmptyLines,
      }
    })
    .filter(step => step.lines.length > 0)

  const tags = data.tags.map(tag => tag.trim()).filter(Boolean)
  const dietForm = resolveRecipeDietForm(data.dietForm ?? existing?.dietForm)
  const dietParts = [dietForm, ...tags]

  const result: RecipeOption = {
    id: existing?.id ?? `recipe-${Date.now()}`,
    name: data.name.trim(),
    category: resolveRecipeCategory(data.category),
    dietForm,
    tags,
    diet: dietParts.join(' · '),
    portions: data.portions && data.portions > 0 ? data.portions : (existing?.portions ?? 10),
    revision: existing?.revision,
    createdByName: existing?.createdByName,
    imageUrl: data.image
      ? URL.createObjectURL(data.image)
      : data.removeImage
        ? undefined
        : existing?.imageUrl,
    ingredients: mappedIngredients,
    steps: mappedSteps,
    usageHistory: existing?.usageHistory ?? [],
  }
  if (data.image) {
    pendingRecipeImageFiles.set(result, data.image)
  }
  if (data.removeImage) {
    pendingRecipeRemoveImage.set(result, true)
  }
  return result
}


function mapApiRecipeToOption(dto: ApiRecipeDto, existingUsage?: RecipeArchiveEntry[]): RecipeOption {
  const tags = dto.tags.map(tag => tag.trim()).filter(Boolean)
  const dietParts = [dto.dietForm, ...tags]
  return {
    id: dto.id,
    name: dto.name,
    category: dto.category,
    dietForm: dto.dietForm,
    tags,
    diet: dietParts.join(' · '),
    imageUrl: dto.imageDataUrl ?? undefined,
    portions: dto.portions,
    revision: dto.revision,
    readOnly: !dto.canEdit,
    plannerSourceId: dto.plannerSourceId ?? undefined,
    createdByName: dto.createdByName ?? undefined,
    ingredients: dto.ingredients.map(ing => ({
      name: ing.name,
      amount: ing.amount,
      category: ing.category,
      ...(ing.type ? { type: ing.type } : {}),
    })),
    steps: dto.steps.map(step => ({
      title: step.title,
      ingredientCount: step.ingredientCount,
      lines: step.lines.map(line => line.map(seg => (
        seg.chip ? { chip: seg.chip } : { text: seg.text ?? '' }
      ))),
    })),
    usageHistory: existingUsage ?? [],
  }
}

async function buildRecipeWritePayload(recipe: RecipeOption, existing?: RecipeOption): Promise<RecipeWritePayload> {
  const pendingFile = pendingRecipeImageFiles.get(recipe)
  const removeImage = pendingRecipeRemoveImage.get(recipe) === true
    || (!recipe.imageUrl && Boolean(existing?.imageUrl))

  let imageDataUrl: string | null = null
  if (pendingFile) {
    imageDataUrl = await fileToValidatedImageDataUrl(pendingFile)
  }
  else if (recipe.imageUrl && recipe.imageUrl.startsWith('data:')) {
    const check = validateRecipeImageDataUrl(recipe.imageUrl)
    if (!check.valid) {
      throw new Error(check.error ?? 'Ungültiges Rezeptbild.')
    }
    imageDataUrl = check.value
  }

  const payload: RecipeWritePayload = {
    name: recipe.name.trim(),
    category: recipe.category as ApiRecipeCategory,
    dietForm: recipe.dietForm as ApiRecipeDietForm,
    tags: recipe.tags.map(tag => tag.trim()).filter(Boolean),
    portions: recipe.portions > 0 ? Math.round(recipe.portions) : 10,
    imageDataUrl,
    ...(existing ? { revision: existing.revision, removeImage } : {}),
    ingredients: recipe.ingredients.map(ing => ({
      name: ing.name.trim(),
      amount: ing.amount.trim(),
      category: ing.category.trim() || 'Sonstiges',
      type: ing.type?.trim() || null,
    })),
    steps: recipe.steps.map(step => ({
      title: step.title.trim() || 'Schritt',
      ingredientCount: step.ingredientCount,
      lines: step.lines.map(line => line
        .filter(seg => Boolean(seg.chip) || Boolean(seg.text))
        .map(seg => (seg.chip ? { chip: seg.chip.trim() } : { text: seg.text ?? '' })),
      ).filter(line => line.length > 0),
    })),
  }

  if (!validateRecipeWritePayload(payload, Boolean(existing))) {
    throw new Error('Bitte prüfe die Rezeptdaten vor dem Speichern.')
  }
  return payload
}

export function useRecipes() {
  const { user, activeOrganization, frontendOnly } = useCurrentUser()
  const sharedRecipes = useScopedFeatureState<RecipeOption[]>(
    'recipes',
    () => [],
  )
  const demoRecipesLoaded = useScopedFeatureState<boolean>(
    'recipes-demo-loaded',
    () => false,
  )
  if (import.meta.dev && frontendOnly && !demoRecipesLoaded.value && sharedRecipes.value.length === 0) {
    demoRecipesLoaded.value = true
    void import('@/mocks/recipes').then(({ INITIAL_RECIPES }) => {
      if (sharedRecipes.value.length === 0) {
        sharedRecipes.value = structuredClone(INITIAL_RECIPES)
      }
    })
  }
  const customRecipeTags = useScopedFeatureState<string[]>('recipe-tags', () => [])
  const recipesStatus = useScopedFeatureState<'idle' | 'loading' | 'ready' | 'error'>(
    'recipes-status',
    () => (frontendOnly ? 'ready' : 'idle'),
  )
  const recipesError = useScopedFeatureState<string>('recipes-error', () => '')
  const recipesBusy = useScopedFeatureState<boolean>('recipes-busy', () => false)
  const loadedOrgId = useScopedFeatureState<string | null>('recipes-loaded-org', () => null)

  const getContext = () => {
    const userId = user.value.id
    const organizationId = activeOrganization.value?.id
    if (!userId || !organizationId || !isValidBigIntId(organizationId)) return null
    return { userId, organizationId }
  }

  const readSession = createCookbookReadSession(
    getContext,
    (organizationId, signal) => cookbookApi.getRecipes(organizationId, signal),
    (state) => {
      recipesStatus.value = state.status
      recipesError.value = state.error
      if (state.status === 'ready' && state.data) {
        const previousUsage = new Map(sharedRecipes.value.map(r => [r.id, r.usageHistory ?? []]))
        const imageById = new Map(state.data.recipes.map(dto => [dto.id, dto.imageDataUrl]))
        sharedRecipes.value = state.data.recipes.map((dto) => {
          const recipe = mapApiRecipeToOption(dto, previousUsage.get(dto.id))
          // Planer-Kopien speichern kein eigenes Bild, sie zeigen das des Originals.
          return dto.plannerSourceId
            ? { ...recipe, imageUrl: imageById.get(dto.plannerSourceId) ?? undefined }
            : recipe
        })
        loadedOrgId.value = state.data.organizationId
      }
      else if (state.status === 'error') {
        sharedRecipes.value = []
      }
    },
  )

  async function loadRecipes(force = false) {
    if (frontendOnly) {
      recipesStatus.value = 'ready'
      return
    }
    const ctx = getContext()
    if (!ctx) {
      readSession.invalidate()
      sharedRecipes.value = []
      loadedOrgId.value = null
      return
    }
    if (!force && loadedOrgId.value === ctx.organizationId && recipesStatus.value === 'ready') {
      return
    }
    await readSession.load({ silent: force && recipesStatus.value === 'ready' })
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
        if (event.type === 'cookbook.recipe.changed') {
          void loadRecipes(true)
        }
      },
      onReconnect() {
        if (getContext()) {
          void loadRecipes(true)
        }
      },
    })
  }

  async function refreshUsage(recipeId: string): Promise<RecipeArchiveEntry[]> {
    if (frontendOnly) {
      return findRecipe(recipeId)?.usageHistory ?? []
    }
    const ctx = getContext()
    if (!ctx || !isValidBigIntId(recipeId)) return []
    try {
      const response = await cookbookApi.getRecipeUsage(ctx.organizationId, recipeId)
      const entries: RecipeArchiveEntry[] = response.entries.map(e => ({
        id: e.id,
        eventName: e.eventName,
        dateLabel: e.dateLabel,
        portions: e.portions,
      }))
      sharedRecipes.value = sharedRecipes.value.map(recipe =>
        recipe.id === recipeId ? { ...recipe, usageHistory: entries } : recipe,
      )
      return entries
    }
    catch (error) {
      const errorMessage = cookbookErrorMessage(error)
      recipesError.value = errorMessage
      toast.error(errorMessage)
      return []
    }
  }

  if (!frontendOnly && import.meta.client) {
    watch(
      () => [user.value.id, activeOrganization.value?.id] as const,
      ([, orgId]) => {
        if (orgId) {
          void loadRecipes()
        }
        else {
          readSession.invalidate()
          sharedRecipes.value = []
          loadedOrgId.value = null
        }
      },
      { immediate: true },
    )
    onScopeDispose(() => readSession.invalidate())
  }

  const availableTags = computed(() => {
    const tagSet = new Set<string>([...DEFAULT_RECIPE_TAGS, ...customRecipeTags.value])
    for (const recipe of sharedRecipes.value) {
      for (const tag of recipe.tags) {
        if (tag.trim()) tagSet.add(tag.trim())
      }
    }
    return Array.from(tagSet)
  })

  function registerTag(tag: string) {
    const trimmed = tag.trim()
    if (!trimmed || customRecipeTags.value.includes(trimmed)) return
    customRecipeTags.value = [...customRecipeTags.value, trimmed]
  }

  async function addRecipe(recipe: RecipeOption): Promise<{ ok: boolean; error?: string; recipe?: RecipeOption }> {
    if (frontendOnly) {
      sharedRecipes.value = [recipe, ...sharedRecipes.value]
      useDashboardDemoSync().addNewsItem({
        kind: 'recipe',
        actor: user.value.firstName?.trim() || 'Du',
        verb: 'hat ein Rezept angelegt:',
        subject: recipe.name,
        areaLabel: 'Kochbuch',
        to: '/cookbook',
      })
      return { ok: true, recipe }
    }
    const ctx = getContext()
    if (!ctx) {
      const errorMessage = 'Keine aktive Organisation ausgewählt.'
      recipesError.value = errorMessage
      toast.error(errorMessage)
      return { ok: false, error: errorMessage }
    }
    recipesBusy.value = true
    recipesError.value = ''
    try {
      const payload = await buildRecipeWritePayload(recipe)
      const created = await cookbookApi.createRecipe(ctx.organizationId, payload)
      if (activeOrganization.value?.id !== ctx.organizationId) {
        return { ok: false, error: 'Die aktive Organisation wurde gewechselt.' }
      }
      const mapped = mapApiRecipeToOption(created, [])
      sharedRecipes.value = [mapped, ...sharedRecipes.value.filter(r => r.id !== mapped.id)]
      recipesStatus.value = 'ready'
      return { ok: true, recipe: mapped }
    }
    catch (error) {
      const errorMessage = cookbookErrorMessage(error)
      if (activeOrganization.value?.id === ctx.organizationId) {
        recipesError.value = errorMessage
        toast.error(errorMessage)
      }
      return { ok: false, error: errorMessage }
    }
    finally {
      recipesBusy.value = false
    }
  }

  /** Passt ein Rezept nur für den Planer an. Das Original bleibt unverändert, das Ergebnis ist immer eine neue Kopie. */
  async function customizeRecipeForPlanner(
    base: RecipeOption,
    data: RecipeModalSavePayload,
  ): Promise<{ ok: boolean; error?: string; recipe?: RecipeOption }> {
    const adjusted = createRecipeFromModalData({ ...data, image: null, removeImage: false }, base)
    if (frontendOnly) {
      const copy = { ...adjusted, id: `recipe-${Date.now()}`, plannerSourceId: base.plannerSourceId ?? base.id }
      sharedRecipes.value = [copy, ...sharedRecipes.value]
      return { ok: true, recipe: copy }
    }
    const ctx = getContext()
    if (!ctx) {
      const errorMessage = 'Keine aktive Organisation ausgewählt.'
      toast.error(errorMessage)
      return { ok: false, error: errorMessage }
    }
    recipesBusy.value = true
    try {
      const payload = await buildRecipeWritePayload({ ...adjusted, imageUrl: undefined })
      const created = await cookbookApi.createPlannerCopy(ctx.organizationId, base.id, payload)
      if (activeOrganization.value?.id !== ctx.organizationId) {
        return { ok: false, error: 'Die aktive Organisation wurde gewechselt.' }
      }
      const mapped = { ...mapApiRecipeToOption(created, []), imageUrl: base.imageUrl }
      sharedRecipes.value = [mapped, ...sharedRecipes.value.filter(r => r.id !== mapped.id)]
      return { ok: true, recipe: mapped }
    }
    catch (error) {
      const errorMessage = cookbookErrorMessage(error)
      if (activeOrganization.value?.id === ctx.organizationId) {
        toast.error(errorMessage)
      }
      return { ok: false, error: errorMessage }
    }
    finally {
      recipesBusy.value = false
    }
  }

  async function updateRecipe(id: string, updated: RecipeOption): Promise<{ ok: boolean; error?: string; recipe?: RecipeOption }> {
    if (frontendOnly) {
      sharedRecipes.value = sharedRecipes.value.map(recipe =>
        recipe.id === id ? updated : recipe,
      )
      useDashboardDemoSync().addNewsItem({
        kind: 'recipe',
        actor: user.value.firstName?.trim() || 'Du',
        verb: 'hat ein Rezept bearbeitet:',
        subject: updated.name,
        areaLabel: 'Kochbuch',
        to: '/cookbook',
      })
      return { ok: true, recipe: updated }
    }
    const ctx = getContext()
    const existing = findRecipe(id)
    if (!ctx || !existing || !existing.revision) {
      const errorMessage = 'Das Rezept konnte nicht aktualisiert werden. Lade die Liste neu.'
      recipesError.value = errorMessage
      toast.error(errorMessage)
      return { ok: false, error: errorMessage }
    }
    recipesBusy.value = true
    recipesError.value = ''
    try {
      assertBigIntId(id, 'Rezept-ID')
      const payload = await buildRecipeWritePayload(updated, existing)
      const saved = await cookbookApi.updateRecipe(ctx.organizationId, id, payload)
      if (activeOrganization.value?.id !== ctx.organizationId) {
        return { ok: false, error: 'Die aktive Organisation wurde gewechselt.' }
      }
      const mapped = mapApiRecipeToOption(saved, existing.usageHistory)
      sharedRecipes.value = sharedRecipes.value.map(recipe =>
        recipe.id === id ? mapped : recipe,
      )
      return { ok: true, recipe: mapped }
    }
    catch (error) {
      const errorMessage = cookbookErrorMessage(error)
      if (activeOrganization.value?.id === ctx.organizationId) {
        recipesError.value = errorMessage
        toast.error(errorMessage)
        const status = (error as { statusCode?: number; status?: number } | null)?.statusCode
          ?? (error as { status?: number } | null)?.status
        if (status === 409) {
          await loadRecipes(true)
        }
      }
      return { ok: false, error: errorMessage }
    }
    finally {
      recipesBusy.value = false
    }
  }

  async function deleteRecipe(id: string): Promise<{ ok: boolean; error?: string }> {
    if (frontendOnly) {
      sharedRecipes.value = sharedRecipes.value.filter(recipe => recipe.id !== id)
      return { ok: true }
    }
    const ctx = getContext()
    const existing = findRecipe(id)
    if (!ctx || !existing || !existing.revision) {
      const errorMessage = 'Das Rezept konnte nicht gelöscht werden. Lade die Liste neu.'
      recipesError.value = errorMessage
      toast.error(errorMessage)
      return { ok: false, error: errorMessage }
    }
    recipesBusy.value = true
    recipesError.value = ''
    try {
      assertBigIntId(id, 'Rezept-ID')
      await cookbookApi.archiveRecipe(ctx.organizationId, id, existing.revision!)
      if (activeOrganization.value?.id !== ctx.organizationId) {
        return { ok: false, error: 'Die aktive Organisation wurde gewechselt.' }
      }
      sharedRecipes.value = sharedRecipes.value.filter(recipe => recipe.id !== id)
      return { ok: true }
    }
    catch (error) {
      const errorMessage = cookbookErrorMessage(error)
      if (activeOrganization.value?.id === ctx.organizationId) {
        recipesError.value = errorMessage
        toast.error(errorMessage)
        await loadRecipes(true)
      }
      return { ok: false, error: errorMessage }
    }
    finally {
      recipesBusy.value = false
    }
  }

  function findRecipe(id?: string): RecipeOption | null {
    if (!id) return null
    return sharedRecipes.value.find(recipe => recipe.id === id) ?? null
  }

  // Planer-Kopien gehören nur zu ihrem Termin und erscheinen weder im Kochbuch noch in der Rezeptauswahl.
  const recipes = computed(() => sharedRecipes.value.filter(recipe => !recipe.plannerSourceId))

  return {
    recipes,
    recipesStatus,
    recipesError,
    recipesBusy,
    availableTags,
    registerTag,
    loadRecipes,
    refreshUsage,
    addRecipe,
    updateRecipe,
    customizeRecipeForPlanner,
    deleteRecipe,
    findRecipe,
  }
}
