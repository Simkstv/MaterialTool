export const API_RECIPE_CATEGORIES = [
  'Frühstück',
  'Vorspeise',
  'Hauptgericht',
  'Beilage',
  'Dessert',
  'Snack',
] as const

export type ApiRecipeCategory = (typeof API_RECIPE_CATEGORIES)[number]

export const API_RECIPE_DIET_FORMS = [
  'Vegan',
  'Vegetarisch',
  'Mit Fleisch',
  'Mit Fisch',
] as const

export type ApiRecipeDietForm = (typeof API_RECIPE_DIET_FORMS)[number]

export const ALLOWED_RECIPE_IMAGE_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const

export const MAX_RECIPE_IMAGE_BYTES = 2 * 1024 * 1024
export const MAX_RECIPE_IMAGE_DATA_URL_LENGTH = 2_900_000
const MAX_UINT64 = 18446744073709551615n
const DECIMAL_ID_REGEX = /^[1-9][0-9]{0,19}$/
const ACTION_KEY_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/
const IMAGE_DATA_URL_REGEX = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/
const CONTROL_CHAR_REGEX = /[\u0000-\u001f\u007f-\u009f]/
const TEXT_CONTROL_CHAR_REGEX = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/

export interface ApiRecipeIngredientDto {
  name: string
  amount: string
  category: string
  type: string | null
}

export interface ApiRecipeStepSegmentDto {
  text?: string | null
  chip?: string | null
}

export interface ApiRecipeStepDto {
  title: string
  ingredientCount: number
  lines: ApiRecipeStepSegmentDto[][]
}

export interface ApiRecipeDto {
  id: string
  organizationId: string
  name: string
  category: ApiRecipeCategory
  dietForm: ApiRecipeDietForm
  tags: string[]
  imageDataUrl: string | null
  portions: number
  revision: number
  ingredients: ApiRecipeIngredientDto[]
  steps: ApiRecipeStepDto[]
  createdAt: string
  updatedAt: string
  createdByName: string | null
  canEdit: boolean
  canDelete: boolean
}

export interface ApiRecipeListDto {
  organizationId: string
  recipes: ApiRecipeDto[]
}

export interface ApiRecipeUsageEntryDto {
  id: string
  eventName: string
  dateLabel: string
  portions: number
}

export interface ApiRecipeUsageListDto {
  organizationId: string
  recipeId: string
  entries: ApiRecipeUsageEntryDto[]
}

export interface ApiCustomIngredientDto {
  id: string
  organizationId: string
  name: string
  defaultUnit: string
  category: string
  defaultType: string
  updatedAt: string
}

export interface ApiCustomIngredientListDto {
  organizationId: string
  ingredients: ApiCustomIngredientDto[]
}

export interface ApiShoppingListItemDto {
  id: string
  itemKey: string
  isCustom: boolean
  name: string
  amount: string
  category: string
  isChecked: boolean
  position: number
}

export interface ApiShoppingListDto {
  id: string
  organizationId: string
  actionKey: string
  recipeEntryKeys: string[]
  recipePortionOverrides: Record<string, number>
  hiddenIngredientKeys: string[]
  items: ApiShoppingListItemDto[]
  revision: number
  createdAt: string
  updatedAt: string
}

export interface ApiShoppingListCollectionDto {
  organizationId: string
  shoppingLists: ApiShoppingListDto[]
}

export interface ApiShoppingRecipeEntryDto {
  /** `{blockId}-{recipeId}`, passend zu `recipeEntryKeys` der Listen */
  key: string
  /** YYYY-MM-DD */
  date: string
  recipe: {
    id: string
    name: string
    portions: number
    ingredients: ApiRecipeIngredientDto[]
  }
}

export interface ApiShoppingQuickAccessActionDto {
  id: string
  organizationId: string
  title: string
  startDate: string
  endDate: string
  lists: ApiShoppingListDto[]
  recipeEntries: ApiShoppingRecipeEntryDto[]
}

export interface ApiShoppingQuickAccessDto {
  organizationId: string
  actions: ApiShoppingQuickAccessActionDto[]
}

export interface RecipeWritePayload {
  name: string
  category: ApiRecipeCategory
  dietForm: ApiRecipeDietForm
  tags: string[]
  portions: number
  imageDataUrl: string | null
  removeImage?: boolean
  revision?: number
  ingredients: Array<{
    name: string
    amount: string
    category: string
    type?: string | null
  }>
  steps: Array<{
    title: string
    ingredientCount: number
    lines: Array<Array<{ text?: string; chip?: string }>>
  }>
}

export interface CustomIngredientWritePayload {
  mode?: 'create' | 'edit' | 'learn'
  expectedId?: string
  expectedUpdatedAt?: string
  name: string
  defaultUnit: string
  category: string
  defaultType: string
}

export interface ShoppingListWritePayload {
  actionKey: string
  recipeEntryKeys: string[]
  recipePortionOverrides: Record<string, number>
  hiddenIngredientKeys: string[]
  customItems: Array<{
    itemKey: string
    name: string
    amount: string
    category: string
    isChecked: boolean
  }>
  checkedIngredientKeys: string[]
  revision?: number
}

export interface ShoppingItemCheckedPayload {
  isChecked: boolean
  revision: number
  itemKey?: string
}

export interface CookbookReadContext {
  userId: string
  organizationId: string
}

export interface CookbookReadState<T> {
  status: 'idle' | 'loading' | 'ready' | 'error'
  data: T | null
  error: string
}

export class InvalidCookbookResponseError extends Error {}

function invalidResponse(message = 'Die Kochbuch-Antwort ist ungültig oder gehört nicht zu dieser Organisation.'): never {
  throw new InvalidCookbookResponseError(message)
}

function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalidResponse()
  return value as Record<string, unknown>
}

function asString(value: unknown): string {
  if (typeof value !== 'string') invalidResponse()
  return value
}

function asOptionalString(value: unknown): string | null {
  if (value === null || value === undefined) return null
  return asString(value)
}

function asUint(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 4294967295) invalidResponse()
  return value
}

function asPositiveUint(value: unknown): number {
  const n = asUint(value)
  if (n < 1) invalidResponse()
  return n
}

export function isValidBigIntId(value: unknown): value is string {
  if (typeof value !== 'string' || !DECIMAL_ID_REGEX.test(value)) return false
  try {
    return BigInt(value) <= MAX_UINT64
  }
  catch {
    return false
  }
}

export function assertBigIntId(value: string, label = 'ID'): string {
  if (!isValidBigIntId(value)) {
    throw new Error(`Ungültige ${label}.`)
  }
  return value
}

export function isValidActionKey(value: unknown): value is string {
  return typeof value === 'string' && ACTION_KEY_REGEX.test(value.trim())
}

export function assertActionKey(value: string): string {
  const trimmed = value.trim()
  if (!ACTION_KEY_REGEX.test(trimmed)) {
    throw new Error('Ungültige Aktions-ID.')
  }
  return trimmed
}

export function cookbookBasePath(organizationId: string): string {
  assertBigIntId(organizationId, 'Organisations-ID')
  return `/api/organizations/${organizationId}/cookbook`
}

export function cookbookPaths(organizationId: string) {
  const base = cookbookBasePath(organizationId)
  return {
    recipes: `${base}/recipes`,
    recipe: (recipeId: string) => `${base}/recipes/${assertBigIntId(recipeId, 'Rezept-ID')}`,
    recipeUsage: (recipeId: string) => `${base}/recipes/${assertBigIntId(recipeId, 'Rezept-ID')}/usage`,
    customIngredients: `${base}/custom-ingredients`,
    customIngredient: (ingredientId: string) => `${base}/custom-ingredients/${assertBigIntId(ingredientId, 'Zutaten-ID')}`,
    shoppingLists: `${base}/shopping-lists`,
    shoppingList: (listId: string) => `${base}/shopping-lists/${assertBigIntId(listId, 'Einkaufslisten-ID')}`,
    shoppingItemChecked: (listId: string, itemId: string) => {
      const validList = assertBigIntId(listId, 'Einkaufslisten-ID')
      const safeItem = itemId === 'key' ? 'key' : assertBigIntId(itemId, 'Artikel-ID')
      return `${base}/shopping-lists/${validList}/items/${safeItem}/checked`
    },
    shoppingQuickAccess: `${base}/shopping-quick-access`,
  }
}

function decodeBase64Bytes(base64: string): Uint8Array | null {
  if (typeof globalThis.atob !== 'function') return null
  try {
    const binary = globalThis.atob(base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i)
    }
    return bytes
  }
  catch {
    return null
  }
}

function matchesMagicBytes(mime: string, bytes: Uint8Array): boolean {
  if (mime === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF
  }
  if (mime === 'image/png') {
    return bytes.length >= 8
      && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47
      && bytes[4] === 0x0D && bytes[5] === 0x0A && bytes[6] === 0x1A && bytes[7] === 0x0A
  }
  if (mime === 'image/webp') {
    return bytes.length >= 12
      && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
      && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  }
  return false
}

export function validateRecipeImageDataUrl(raw: string | null | undefined): { valid: boolean; value: string | null; error?: string } {
  if (raw === null || raw === undefined) return { valid: true, value: null }
  if (typeof raw !== 'string') {
    return { valid: false, value: null, error: 'Ungültiges Rezeptbild.' }
  }
  const trimmed = raw.trim()
  if (trimmed.length === 0) return { valid: true, value: null }
  if (trimmed.length > MAX_RECIPE_IMAGE_DATA_URL_LENGTH) {
    return { valid: false, value: null, error: 'Das Rezeptbild ist zu groß (maximal 2 MB).' }
  }
  const match = IMAGE_DATA_URL_REGEX.exec(trimmed)
  if (!match) {
    return { valid: false, value: null, error: 'Es sind nur JPEG-, PNG- oder WebP-Bilder erlaubt.' }
  }
  const mime = match[1]!
  const base64 = match[2]!
  const bytes = decodeBase64Bytes(base64)
  if (!bytes || bytes.length === 0) {
    return { valid: false, value: null, error: 'Das Rezeptbild ist beschädigt oder ungültig kodiert.' }
  }
  if (bytes.length > MAX_RECIPE_IMAGE_BYTES) {
    return { valid: false, value: null, error: 'Das Rezeptbild ist zu groß (maximal 2 MB).' }
  }
  if (!matchesMagicBytes(mime, bytes)) {
    return { valid: false, value: null, error: 'Der Bildinhalt stimmt nicht mit dem angegebenen Dateiformat überein.' }
  }
  return { valid: true, value: trimmed }
}

export async function fileToValidatedImageDataUrl(file: File): Promise<string> {
  if (!(ALLOWED_RECIPE_IMAGE_MIMES as readonly string[]).includes(file.type)) {
    throw new Error('Es sind nur JPEG-, PNG- oder WebP-Bilder erlaubt.')
  }
  if (file.size <= 0 || file.size > MAX_RECIPE_IMAGE_BYTES) {
    throw new Error('Das Rezeptbild ist zu groß (maximal 2 MB).')
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('Das Rezeptbild konnte nicht gelesen werden.'))
    }
    reader.onerror = () => reject(new Error('Das Rezeptbild konnte nicht gelesen werden.'))
    reader.readAsDataURL(file)
  })
  const check = validateRecipeImageDataUrl(dataUrl)
  if (!check.valid || !check.value) {
    throw new Error(check.error ?? 'Ungültiges Rezeptbild.')
  }
  return check.value
}

function mapRecipeIngredient(raw: unknown): ApiRecipeIngredientDto {
  const ing = asObject(raw)
  return {
    name: asString(ing.name),
    amount: asString(ing.amount),
    category: asString(ing.category),
    type: asOptionalString(ing.type),
  }
}

/**
 * Rezepte sind organisationsübergreifend geteilt; `organizationId` im Ergebnis nennt die Organisation, der das Rezept gehört.
 * Mit `ownerId` (Antworten auf Schreibzugriffe) muss es genau dieser Organisation gehören.
 */
export function mapRecipeDto(raw: unknown, ownerId?: string): ApiRecipeDto {
  if (ownerId !== undefined) assertBigIntId(ownerId, 'Organisations-ID')
  const obj = asObject(raw)
  if (!isValidBigIntId(obj.organizationId) || !isValidBigIntId(obj.id)) invalidResponse()
  if (ownerId !== undefined && obj.organizationId !== ownerId) invalidResponse()

  const category = asString(obj.category)
  if (!(API_RECIPE_CATEGORIES as readonly string[]).includes(category)) invalidResponse()

  const dietForm = asString(obj.dietForm)
  if (!(API_RECIPE_DIET_FORMS as readonly string[]).includes(dietForm)) invalidResponse()

  if (!Array.isArray(obj.tags) || !Array.isArray(obj.ingredients) || !Array.isArray(obj.steps)) invalidResponse()

  const tags = obj.tags.map(tag => asString(tag))
  const rawImage = asOptionalString(obj.imageDataUrl)
  if (rawImage !== null && !validateRecipeImageDataUrl(rawImage).valid) invalidResponse()

  const ingredients = obj.ingredients.map(mapRecipeIngredient)

  const steps = obj.steps.map((item): ApiRecipeStepDto => {
    const step = asObject(item)
    if (!Array.isArray(step.lines)) invalidResponse()
    const lines = step.lines.map((line) => {
      if (!Array.isArray(line)) invalidResponse()
      return line.map((seg): ApiRecipeStepSegmentDto => {
        const s = asObject(seg)
        const text = s.text == null ? undefined : asString(s.text)
        const chip = s.chip == null ? undefined : asString(s.chip)
        if (Boolean(text) === Boolean(chip)) invalidResponse()
        return text ? { text } : { chip }
      })
    })
    return {
      title: asString(step.title),
      ingredientCount: asUint(step.ingredientCount),
      lines,
    }
  })

  return {
    id: obj.id,
    organizationId: obj.organizationId,
    name: asString(obj.name),
    category: category as ApiRecipeCategory,
    dietForm: dietForm as ApiRecipeDietForm,
    tags,
    imageDataUrl: rawImage,
    portions: asPositiveUint(obj.portions),
    revision: asPositiveUint(obj.revision),
    ingredients,
    steps,
    createdAt: asString(obj.createdAt),
    updatedAt: asString(obj.updatedAt),
    createdByName: asOptionalString(obj.createdByName),
    canEdit: obj.canEdit === true,
    canDelete: obj.canDelete === true,
  }
}

export function mapRecipeList(raw: unknown, organizationId: string): ApiRecipeListDto {
  assertBigIntId(organizationId, 'Organisations-ID')
  const obj = asObject(raw)
  if (obj.organizationId !== organizationId || !Array.isArray(obj.recipes)) invalidResponse()
  const seenIds = new Set<string>()
  const recipes = obj.recipes.map((item) => {
    const mapped = mapRecipeDto(item)
    if (seenIds.has(mapped.id)) invalidResponse()
    seenIds.add(mapped.id)
    return mapped
  })
  return { organizationId, recipes }
}

export function mapRecipeUsageList(raw: unknown, organizationId: string, recipeId: string): ApiRecipeUsageListDto {
  assertBigIntId(organizationId, 'Organisations-ID')
  assertBigIntId(recipeId, 'Rezept-ID')
  const obj = asObject(raw)
  if (obj.organizationId !== organizationId || obj.recipeId !== recipeId || !Array.isArray(obj.entries)) invalidResponse()
  const entries = obj.entries.map((item): ApiRecipeUsageEntryDto => {
    const entry = asObject(item)
    return {
      id: asString(entry.id),
      eventName: asString(entry.eventName),
      dateLabel: asString(entry.dateLabel),
      portions: asUint(entry.portions),
    }
  })
  return { organizationId, recipeId, entries }
}

export function mapCustomIngredientDto(raw: unknown, organizationId: string): ApiCustomIngredientDto {
  assertBigIntId(organizationId, 'Organisations-ID')
  const obj = asObject(raw)
  if (obj.organizationId !== organizationId || !isValidBigIntId(obj.id)) invalidResponse()
  return {
    id: obj.id,
    organizationId,
    name: asString(obj.name),
    defaultUnit: asString(obj.defaultUnit),
    category: asString(obj.category),
    defaultType: asString(obj.defaultType),
    updatedAt: asString(obj.updatedAt),
  }
}

export function mapCustomIngredientList(raw: unknown, organizationId: string): ApiCustomIngredientListDto {
  assertBigIntId(organizationId, 'Organisations-ID')
  const obj = asObject(raw)
  if (obj.organizationId !== organizationId || !Array.isArray(obj.ingredients)) invalidResponse()
  const seenIds = new Set<string>()
  const ingredients = obj.ingredients.map((item) => {
    const mapped = mapCustomIngredientDto(item, organizationId)
    if (seenIds.has(mapped.id)) invalidResponse()
    seenIds.add(mapped.id)
    return mapped
  })
  return { organizationId, ingredients }
}

export function mapShoppingListDto(raw: unknown, organizationId: string): ApiShoppingListDto {
  assertBigIntId(organizationId, 'Organisations-ID')
  const obj = asObject(raw)
  if (obj.organizationId !== organizationId || !isValidBigIntId(obj.id)) invalidResponse()
  if (!isValidActionKey(obj.actionKey)) invalidResponse()
  if (!Array.isArray(obj.recipeEntryKeys) || !Array.isArray(obj.hiddenIngredientKeys) || !Array.isArray(obj.items)) invalidResponse()
  if (!obj.recipePortionOverrides || typeof obj.recipePortionOverrides !== 'object' || Array.isArray(obj.recipePortionOverrides)) invalidResponse()

  const overrides: Record<string, number> = {}
  for (const [key, value] of Object.entries(obj.recipePortionOverrides as Record<string, unknown>)) {
    overrides[key] = asPositiveUint(value)
  }

  const seenItemIds = new Set<string>()
  const seenItemKeys = new Set<string>()
  const items = obj.items.map((rawItem): ApiShoppingListItemDto => {
    const item = asObject(rawItem)
    if (!isValidBigIntId(item.id) || seenItemIds.has(item.id)) invalidResponse()
    const itemKey = asString(item.itemKey)
    if (!itemKey || seenItemKeys.has(itemKey)) invalidResponse()
    if (typeof item.isCustom !== 'boolean' || typeof item.isChecked !== 'boolean') invalidResponse()
    seenItemIds.add(item.id)
    seenItemKeys.add(itemKey)
    return {
      id: item.id,
      itemKey,
      isCustom: item.isCustom,
      name: asString(item.name),
      amount: asString(item.amount),
      category: asString(item.category),
      isChecked: item.isChecked,
      position: asUint(item.position),
    }
  })

  return {
    id: obj.id,
    organizationId,
    actionKey: obj.actionKey.trim(),
    recipeEntryKeys: obj.recipeEntryKeys.map(asString),
    recipePortionOverrides: overrides,
    hiddenIngredientKeys: obj.hiddenIngredientKeys.map(asString),
    items,
    revision: asPositiveUint(obj.revision),
    createdAt: asString(obj.createdAt),
    updatedAt: asString(obj.updatedAt),
  }
}

export function mapShoppingListCollection(raw: unknown, organizationId: string): ApiShoppingListCollectionDto {
  assertBigIntId(organizationId, 'Organisations-ID')
  const obj = asObject(raw)
  if (obj.organizationId !== organizationId || !Array.isArray(obj.shoppingLists)) invalidResponse()
  const seenIds = new Set<string>()
  const shoppingLists = obj.shoppingLists.map((item) => {
    const mapped = mapShoppingListDto(item, organizationId)
    if (seenIds.has(mapped.id)) invalidResponse()
    seenIds.add(mapped.id)
    return mapped
  })
  return { organizationId, shoppingLists }
}

function mapShoppingRecipeEntry(raw: unknown): ApiShoppingRecipeEntryDto {
  const entry = asObject(raw)
  const recipe = asObject(entry.recipe)
  if (!Array.isArray(recipe.ingredients)) invalidResponse()
  return {
    key: asString(entry.key),
    date: asString(entry.date),
    recipe: {
      id: asString(recipe.id),
      name: asString(recipe.name),
      portions: asPositiveUint(recipe.portions),
      ingredients: recipe.ingredients.map(mapRecipeIngredient),
    },
  }
}

export function mapShoppingQuickAccess(raw: unknown, organizationId: string): ApiShoppingQuickAccessDto {
  assertBigIntId(organizationId, 'Organisations-ID')
  const obj = asObject(raw)
  if (obj.organizationId !== organizationId || !Array.isArray(obj.actions)) invalidResponse()
  const actions = obj.actions.map((rawAction): ApiShoppingQuickAccessActionDto => {
    const action = asObject(rawAction)
    if (action.organizationId !== organizationId) invalidResponse()
    if (!Array.isArray(action.lists) || !Array.isArray(action.recipeEntries)) invalidResponse()
    return {
      id: asString(action.id),
      organizationId,
      title: asString(action.title),
      startDate: asString(action.startDate),
      endDate: asString(action.endDate),
      lists: action.lists.map(list => mapShoppingListDto(list, organizationId)),
      recipeEntries: action.recipeEntries.map(mapShoppingRecipeEntry),
    }
  })
  return { organizationId, actions }
}

export function validateRecipeWritePayload(payload: RecipeWritePayload, updating: boolean): boolean {
  const name = payload.name.trim()
  if (!name || name.length > 150 || CONTROL_CHAR_REGEX.test(name)) return false
  if (!(API_RECIPE_CATEGORIES as readonly string[]).includes(payload.category)) return false
  if (!(API_RECIPE_DIET_FORMS as readonly string[]).includes(payload.dietForm)) return false
  if (!Number.isInteger(payload.portions) || payload.portions < 1 || payload.portions > 10_000) return false
  if (updating ? (!Number.isInteger(payload.revision) || (payload.revision ?? 0) < 1) : payload.revision !== undefined) return false
  if (payload.tags.length > 20 || payload.tags.some(t => !t.trim() || t.trim().length > 40 || CONTROL_CHAR_REGEX.test(t))) return false
  if (!validateRecipeImageDataUrl(payload.imageDataUrl).valid) return false
  if (payload.ingredients.length > 150) return false
  for (const ing of payload.ingredients) {
    const ingName = ing.name.trim()
    if (!ingName || ingName.length > 150 || CONTROL_CHAR_REGEX.test(ingName)) return false
    if (ing.amount.trim().length > 60 || CONTROL_CHAR_REGEX.test(ing.amount)) return false
    if (ing.category.trim().length > 80 || CONTROL_CHAR_REGEX.test(ing.category)) return false
    if (ing.type != null && (ing.type.trim().length > 40 || CONTROL_CHAR_REGEX.test(ing.type))) return false
  }
  if (payload.steps.length > 50) return false
  for (const step of payload.steps) {
    const title = step.title.trim()
    if (!title || title.length > 150 || CONTROL_CHAR_REGEX.test(title)) return false
    if (step.lines.length > 40) return false
    for (const line of step.lines) {
      if (line.length > 80) return false
      for (const seg of line) {
        const hasText = Boolean(seg.text && seg.text.length > 0)
        const hasChip = Boolean(seg.chip && seg.chip.length > 0)
        if (hasText === hasChip) return false
        if (hasChip && (seg.chip!.trim().length > 200 || CONTROL_CHAR_REGEX.test(seg.chip!))) return false
        if (hasText && (seg.text!.length > 2000 || TEXT_CONTROL_CHAR_REGEX.test(seg.text!))) return false
      }
    }
  }
  return true
}

export function validateCustomIngredientPayload(payload: CustomIngredientWritePayload): boolean {
  const name = payload.name.trim()
  if (!name || name.length > 150 || CONTROL_CHAR_REGEX.test(name)) return false
  if (payload.defaultUnit.trim().length > 30 || CONTROL_CHAR_REGEX.test(payload.defaultUnit)) return false
  if (payload.category.trim().length > 80 || CONTROL_CHAR_REGEX.test(payload.category)) return false
  if (payload.defaultType.trim().length > 40 || CONTROL_CHAR_REGEX.test(payload.defaultType)) return false
  return true
}

export function validateShoppingListWritePayload(payload: ShoppingListWritePayload, updating: boolean): boolean {
  if (!isValidActionKey(payload.actionKey)) return false
  if (updating ? (!Number.isInteger(payload.revision) || (payload.revision ?? 0) < 1) : payload.revision !== undefined) return false
  if (payload.recipeEntryKeys.length > 200 || payload.recipeEntryKeys.some(k => !k.trim() || k.trim().length > 150 || CONTROL_CHAR_REGEX.test(k))) return false
  if (payload.hiddenIngredientKeys.length > 500 || payload.hiddenIngredientKeys.some(k => !k.trim() || k.trim().length > 200 || CONTROL_CHAR_REGEX.test(k))) return false
  if (payload.checkedIngredientKeys.length > 500 || payload.checkedIngredientKeys.some(k => !k.trim() || k.trim().length > 200 || CONTROL_CHAR_REGEX.test(k))) return false
  const overrides = Object.entries(payload.recipePortionOverrides)
  if (overrides.length > 200) return false
  for (const [key, value] of overrides) {
    if (!key.trim() || key.trim().length > 150 || CONTROL_CHAR_REGEX.test(key)) return false
    if (!Number.isInteger(value) || value < 1 || value > 10_000) return false
  }
  if (payload.customItems.length > 200) return false
  const seenKeys = new Set<string>()
  for (const item of payload.customItems) {
    const key = item.itemKey.trim()
    const name = item.name.trim()
    if (!key || key.length > 200 || CONTROL_CHAR_REGEX.test(key) || seenKeys.has(key)) return false
    if (!name || name.length > 150 || CONTROL_CHAR_REGEX.test(name)) return false
    if (item.amount.trim().length > 60 || CONTROL_CHAR_REGEX.test(item.amount)) return false
    if (item.category.trim().length > 80 || CONTROL_CHAR_REGEX.test(item.category)) return false
    seenKeys.add(key)
  }
  return true
}

export function cookbookErrorMessage(error: unknown): string {
  if (error instanceof InvalidCookbookResponseError) return error.message
  const failure = error as { statusCode?: number; status?: number; data?: { errorCode?: string; message?: string } } | null
  const code = failure?.statusCode ?? failure?.status
  const errorCode = failure?.data?.errorCode
  switch (code) {
    case 400:
      if (errorCode === 'INVALID_RECIPE_IMAGE') {
        return failure?.data?.message || 'Das Rezeptbild ist ungültig (nur JPEG, PNG oder WebP bis 2 MB).'
      }
      return failure?.data?.message || 'Bitte prüfe deine Eingaben.'
    case 401:
      return 'Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.'
    case 403:
      if (errorCode === 'MODULE_DISABLED') {
        return 'Das Kochbuch-Modul ist für diese Organisation nicht aktiviert.'
      }
      if (errorCode === 'RECIPE_NOT_CREATOR') {
        return 'Nur wer das Rezept erstellt hat, darf es bearbeiten oder löschen.'
      }
      return 'Du hast keine Berechtigung für diese Aktion im Kochbuch.'
    case 404:
      return 'Der angeforderte Eintrag im Kochbuch wurde nicht gefunden.'
    case 409:
      if (errorCode === 'SHOPPING_LIST_REVISION_CONFLICT') {
        return 'Die Einkaufsliste wurde zwischenzeitlich geändert. Sie wurde neu geladen.'
      }
      if (errorCode === 'RECIPE_REVISION_CONFLICT') {
        return 'Das Rezept wurde zwischenzeitlich geändert. Lade es erneut.'
      }
      return 'Der Eintrag wurde zwischenzeitlich geändert. Bitte lade die Ansicht neu.'
    case 413:
      return 'Die übermittelten Daten sind zu groß (Rezeptbilder maximal 2 MB).'
    default:
      return 'Die Anfrage an das Kochbuch konnte nicht abgeschlossen werden. Bitte versuche es erneut.'
  }
}

export function emptyCookbookReadState<T>(): CookbookReadState<T> {
  return { status: 'idle', data: null, error: '' }
}

// Race-safe read session capturing both user identity and organization scope.
// Abort cancels network work; generation checks prevent stale writes.
export function createCookbookReadSession<T>(
  getContext: () => CookbookReadContext | null,
  request: (organizationId: string, signal: AbortSignal) => Promise<T>,
  publish: (state: CookbookReadState<T>) => void,
) {
  let generation = 0
  let controller: AbortController | undefined

  function invalidate() {
    generation++
    controller?.abort()
    controller = undefined
    publish(emptyCookbookReadState<T>())
  }

  async function load(options?: { silent?: boolean }) {
    const silent = options?.silent === true
    if (silent) {
      generation++
      controller?.abort()
      controller = undefined
    }
    else {
      invalidate()
    }
    const context = getContext()
    if (!context) return
    const { userId, organizationId } = context
    const ticket = generation
    const abort = new AbortController()
    controller = abort

    const isCurrent = () => {
      const next = getContext()
      return generation === ticket && !abort.signal.aborted
        && next?.userId === userId && next.organizationId === organizationId
    }

    if (!silent) publish({ status: 'loading', data: null, error: '' })
    try {
      assertBigIntId(organizationId, 'Organisations-ID')
      const data = await request(organizationId, abort.signal)
      if (isCurrent()) {
        publish({ status: 'ready', data, error: '' })
      }
    }
    catch (error) {
      if (isCurrent() && !silent) {
        publish({ status: 'error', data: null, error: cookbookErrorMessage(error) })
      }
    }
    finally {
      if (controller === abort) controller = undefined
    }
  }

  return { load, invalidate }
}
