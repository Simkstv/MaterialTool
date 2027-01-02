import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')

function load(path, imports = {}) {
  const { outputText, diagnostics } = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true },
    reportDiagnostics: true,
  })
  assert.equal(diagnostics.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0)
  const module = { exports: {} }
  runInNewContext(outputText, {
    module,
    exports: module.exports,
    AbortController,
    BigInt,
    atob: globalThis.atob,
    btoa: globalThis.btoa,
    require: (name) => {
      if (!(name in imports)) throw Error(`Unexpected import: ${name}`)
      return imports[name]
    },
  })
  return module.exports
}

const model = load('../app/lib/cookbookApiModel.ts')
const {
  isValidBigIntId,
  cookbookBasePath,
  cookbookPaths,
  validateRecipeImageDataUrl,
  mapRecipeDto,
  mapRecipeList,
  mapRecipeUsageList,
  mapCustomIngredientList,
  mapShoppingListDto,
  mapShoppingListCollection,
  mapShoppingQuickAccess,
  validateRecipeWritePayload,
  validateCustomIngredientPayload,
  validateShoppingListWritePayload,
  cookbookErrorMessage,
  createCookbookReadSession,
  MAX_RECIPE_IMAGE_BYTES,
} = model

const ORG = '18446744073709551615'
const OTHER_ORG = '18446744073709551614'
const RECIPE_ID = '9007199254740993123'
const LIST_ID = '9007199254740993456'
const ITEM_ID = '9007199254740993789'

// Minimal valid magic-byte payloads
const JPEG_DATA_URL = `data:image/jpeg;base64,${Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10]).toString('base64')}`
const PNG_DATA_URL = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00]).toString('base64')}`
const WEBP_DATA_URL = `data:image/webp;base64,${Buffer.from([0x52, 0x49, 0x46, 0x46, 0x04, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]).toString('base64')}`

const sampleRecipeDto = (extra = {}) => ({
  id: RECIPE_ID,
  organizationId: ORG,
  name: 'Linsencurry',
  category: 'Hauptgericht',
  dietForm: 'Vegan',
  tags: ['Laktosefrei'],
  imageDataUrl: PNG_DATA_URL,
  portions: 10,
  revision: 1,
  ingredients: [{ name: 'Rote Linsen', amount: '750 g', category: 'Nudeln, Reis & Co.', type: 'Vegan' }],
  steps: [{
    title: 'Vorbereitung',
    ingredientCount: 1,
    lines: [[{ text: 'Die ' }, { chip: '750 g Rote Linsen' }, { text: ' abspülen.' }]],
  }],
  createdAt: '2026-12-30T00:00:00.000000',
  updatedAt: '2026-12-30T00:00:00.000000',
  ...extra,
})

const sampleShoppingListDto = (extra = {}) => ({
  id: LIST_ID,
  organizationId: ORG,
  actionKey: 'sommerlager-2027',
  recipeEntryKeys: ['mittagessen-d1-1'],
  recipePortionOverrides: { 'mittagessen-d1-1': 24 },
  hiddenIngredientKeys: ['salz'],
  items: [{
    id: ITEM_ID,
    itemKey: 'custom:c1',
    isCustom: true,
    name: 'Küchenrolle',
    amount: '4 Stk.',
    category: 'Drogerie',
    isChecked: true,
    position: 0,
  }],
  revision: 3,
  createdAt: '2026-12-30T00:00:00.000000',
  updatedAt: '2026-12-30T00:00:00.000000',
  ...extra,
})

function deferred() {
  let resolve, reject
  const promise = new Promise((ok, no) => { resolve = ok; reject = no })
  return { promise, resolve, reject }
}

function makeReader(request) {
  let context = { userId: '1', organizationId: ORG }
  let state
  const calls = []
  const session = createCookbookReadSession(
    () => context,
    (orgId, signal) => {
      const d = deferred()
      calls.push({ ...d, orgId, signal })
      return request ? request(orgId, signal, d) : d.promise
    },
    (next) => { state = next },
  )
  return {
    ...session,
    calls,
    setContext: (next) => { context = next },
    get state() { return state },
  }
}

test('BIGINT IDs stay exact decimal strings and malformed IDs fail closed', () => {
  assert.equal(isValidBigIntId(ORG), true)
  assert.equal(cookbookBasePath(ORG), `/api/organizations/${ORG}/cookbook`)
  assert.equal(
    cookbookPaths(ORG).recipe(RECIPE_ID),
    `/api/organizations/${ORG}/cookbook/recipes/${RECIPE_ID}`,
  )
  assert.equal(
    cookbookPaths(ORG).shoppingItemChecked(LIST_ID, 'key'),
    `/api/organizations/${ORG}/cookbook/shopping-lists/${LIST_ID}/items/key/checked`,
  )
  for (const bad of ['0', '01', '-1', '1/2', 'abc', '18446744073709551616', 123, null]) {
    assert.equal(isValidBigIntId(bad), false)
  }
  assert.throws(() => cookbookBasePath('18446744073709551616'))
  assert.throws(() => cookbookPaths(ORG).recipe('0'))
  assert.throws(() => cookbookPaths(ORG).shoppingItemChecked(LIST_ID, 'not-an-id'))
})

test('image validation enforces MIME allowlist, magic bytes, and 2 MB limit', () => {
  assert.deepEqual({ ...validateRecipeImageDataUrl(null) }, { valid: true, value: null })
  assert.deepEqual({ ...validateRecipeImageDataUrl('') }, { valid: true, value: null })
  assert.equal(validateRecipeImageDataUrl(JPEG_DATA_URL).valid, true)
  assert.equal(validateRecipeImageDataUrl(PNG_DATA_URL).valid, true)
  assert.equal(validateRecipeImageDataUrl(WEBP_DATA_URL).valid, true)

  // Reject SVG, GIF, HTTP URLs, javascript URLs, bad base64
  assert.equal(validateRecipeImageDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=').valid, false)
  assert.equal(validateRecipeImageDataUrl('data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==').valid, false)
  assert.equal(validateRecipeImageDataUrl('https://evil.example/a.png').valid, false)
  assert.equal(validateRecipeImageDataUrl('javascript:alert(1)').valid, false)
  assert.equal(validateRecipeImageDataUrl('data:image/png;base64,***invalid***').valid, false)

  // Reject MIME/content mismatch (JPEG bytes labeled as PNG)
  const fakePng = `data:image/png;base64,${Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]).toString('base64')}`
  assert.equal(validateRecipeImageDataUrl(fakePng).valid, false)

  // Reject > 2 MB decoded image
  const oversized = Buffer.alloc(MAX_RECIPE_IMAGE_BYTES + 1)
  oversized[0] = 0x89; oversized[1] = 0x50; oversized[2] = 0x4E; oversized[3] = 0x47
  oversized[4] = 0x0D; oversized[5] = 0x0A; oversized[6] = 0x1A; oversized[7] = 0x0A
  assert.equal(validateRecipeImageDataUrl(`data:image/png;base64,${oversized.toString('base64')}`).valid, false)
})

test('DTO mappers preserve exact BIGINTs and reject cross-organization payloads', () => {
  const mappedRecipes = mapRecipeList({ organizationId: ORG, recipes: [sampleRecipeDto()] }, ORG)
  assert.equal(mappedRecipes.recipes[0].id, RECIPE_ID)
  assert.equal(mappedRecipes.recipes[0].revision, 1)

  assert.throws(() => mapRecipeDto(sampleRecipeDto({ organizationId: OTHER_ORG }), ORG))
  assert.throws(() => mapRecipeList({ organizationId: OTHER_ORG, recipes: [] }, ORG))
  assert.throws(() => mapRecipeList({ organizationId: ORG, recipes: [sampleRecipeDto(), sampleRecipeDto()] }, ORG))
  assert.throws(() => mapRecipeDto(sampleRecipeDto({ category: 'Unbekannt' }), ORG))
  assert.throws(() => mapRecipeDto(sampleRecipeDto({ imageDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }), ORG))

  const usage = mapRecipeUsageList({ organizationId: ORG, recipeId: RECIPE_ID, entries: [] }, ORG, RECIPE_ID)
  assert.deepEqual(usage.entries, [])
  assert.throws(() => mapRecipeUsageList({ organizationId: OTHER_ORG, recipeId: RECIPE_ID, entries: [] }, ORG, RECIPE_ID))

  const ingredients = mapCustomIngredientList({
    organizationId: ORG,
    ingredients: [{
      id: '42',
      organizationId: ORG,
      name: 'Tahin',
      defaultUnit: 'EL',
      category: 'Essig, Öl & Soßen',
      defaultType: 'Vegan',
      updatedAt: '2026-12-30T00:00:00.000000',
    }],
  }, ORG)
  assert.equal(ingredients.ingredients[0].name, 'Tahin')
  assert.throws(() => mapCustomIngredientList({
    organizationId: ORG,
    ingredients: [{
      id: '42',
      organizationId: OTHER_ORG,
      name: 'Tahin',
      defaultUnit: 'EL',
      category: '',
      defaultType: '',
      updatedAt: '2026-12-30T00:00:00.000000',
    }],
  }, ORG))

  const lists = mapShoppingListCollection({ organizationId: ORG, shoppingLists: [sampleShoppingListDto()] }, ORG)
  assert.equal(lists.shoppingLists[0].id, LIST_ID)
  assert.equal(lists.shoppingLists[0].items[0].isChecked, true)
  assert.throws(() => mapShoppingListDto(sampleShoppingListDto({ organizationId: OTHER_ORG }), ORG))
  assert.throws(() => mapShoppingListDto(sampleShoppingListDto({ revision: 0 }), ORG))

  const quick = mapShoppingQuickAccess({ organizationId: ORG, actions: [] }, ORG)
  assert.deepEqual(quick.actions, [])
  assert.throws(() => mapShoppingQuickAccess({ organizationId: OTHER_ORG, actions: [] }, ORG))

  const quickAction = {
    id: '7',
    organizationId: ORG,
    title: 'Maifahrt',
    startDate: '2027-05-14',
    endDate: '2027-05-16',
    lists: [sampleShoppingListDto()],
    recipeEntries: [{
      key: `3-${RECIPE_ID}`,
      date: '2027-05-14',
      recipe: {
        id: RECIPE_ID,
        name: 'Linsencurry',
        portions: 10,
        ingredients: [{ name: 'Rote Linsen', amount: '750 g', category: 'Nudeln, Reis & Co.', type: 'Vegan' }],
      },
    }],
  }
  const mapped = mapShoppingQuickAccess({ organizationId: ORG, actions: [quickAction] }, ORG).actions[0]
  assert.equal(mapped.lists[0].id, LIST_ID)
  assert.equal(mapped.recipeEntries[0].key, `3-${RECIPE_ID}`)
  assert.equal(mapped.recipeEntries[0].recipe.ingredients[0].name, 'Rote Linsen')
  assert.throws(() => mapShoppingQuickAccess({ organizationId: ORG, actions: [{ ...quickAction, lists: undefined }] }, ORG))
  assert.throws(() => mapShoppingQuickAccess({ organizationId: ORG, actions: [{ ...quickAction, organizationId: OTHER_ORG }] }, ORG))
})

test('write validators enforce fields, limits, revisions, and image rules', () => {
  const validRecipe = {
    name: 'Linsencurry',
    category: 'Hauptgericht',
    dietForm: 'Vegan',
    tags: ['Laktosefrei'],
    portions: 10,
    imageDataUrl: PNG_DATA_URL,
    ingredients: [{ name: 'Rote Linsen', amount: '750 g', category: 'Nudeln, Reis & Co.', type: 'Vegan' }],
    steps: [{ title: 'Kochen', ingredientCount: 1, lines: [[{ chip: '750 g Rote Linsen' }]] }],
  }
  assert.equal(validateRecipeWritePayload(validRecipe, false), true)
  assert.equal(validateRecipeWritePayload({ ...validRecipe, revision: 2 }, true), true)
  assert.equal(validateRecipeWritePayload({ ...validRecipe, revision: 2 }, false), false)
  assert.equal(validateRecipeWritePayload(validRecipe, true), false)
  assert.equal(validateRecipeWritePayload({ ...validRecipe, name: '   ' }, false), false)
  assert.equal(validateRecipeWritePayload({ ...validRecipe, portions: 0 }, false), false)
  assert.equal(validateRecipeWritePayload({ ...validRecipe, imageDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }, false), false)
  assert.equal(validateRecipeWritePayload({
    ...validRecipe,
    steps: [{ title: 'Broken', ingredientCount: 0, lines: [[{ text: 'a', chip: 'b' }]] }],
  }, false), false)

  assert.equal(validateCustomIngredientPayload({ name: 'Kurkuma', defaultUnit: 'TL', category: 'Gewürze', defaultType: 'Vegan' }), true)
  assert.equal(validateCustomIngredientPayload({ name: '', defaultUnit: 'TL', category: '', defaultType: '' }), false)
  assert.equal(validateCustomIngredientPayload({ name: 'Bad\u0000Name', defaultUnit: 'TL', category: '', defaultType: '' }), false)

  const validList = {
    actionKey: 'sommerlager-2027',
    recipeEntryKeys: ['mittag-d1-1'],
    recipePortionOverrides: { 'mittag-d1-1': 20 },
    hiddenIngredientKeys: [],
    customItems: [{ itemKey: 'custom:1', name: 'Müllbeutel', amount: '2 Rollen', category: 'Drogerie', isChecked: false }],
    checkedIngredientKeys: ['zwiebeln'],
  }
  assert.equal(validateShoppingListWritePayload(validList, false), true)
  assert.equal(validateShoppingListWritePayload({ ...validList, revision: 1 }, true), true)
  assert.equal(validateShoppingListWritePayload({ ...validList, actionKey: '../bad' }, false), false)
  assert.equal(validateShoppingListWritePayload({ ...validList, recipePortionOverrides: { a: 0 } }, false), false)
  assert.equal(validateShoppingListWritePayload({
    ...validList,
    customItems: [...validList.customItems, ...validList.customItems],
  }, false), false)
})

test('read session cancels stale requests and ignores late responses across org/user switches', async () => {
  const reader = makeReader()
  const first = reader.load()
  assert.equal(reader.calls.length, 1)
  assert.equal(reader.state.status, 'loading')

  reader.setContext({ userId: '1', organizationId: OTHER_ORG })
  const second = reader.load()
  assert.equal(reader.calls[0].signal.aborted, true)

  reader.calls[1].resolve({ organizationId: OTHER_ORG, recipes: [] })
  await second
  assert.equal(reader.state.status, 'ready')
  assert.equal(reader.state.data.organizationId, OTHER_ORG)

  reader.calls[0].resolve({ organizationId: ORG, recipes: [sampleRecipeDto()] })
  await first
  assert.equal(reader.state.data.organizationId, OTHER_ORG)

  reader.invalidate()
  assert.equal(reader.state.status, 'idle')
  assert.equal(reader.state.data, null)
})

test('read session skips requests without org context and maps German errors', async () => {
  const reader = makeReader()
  reader.setContext(null)
  await reader.load()
  assert.equal(reader.calls.length, 0)

  assert.match(cookbookErrorMessage({ statusCode: 400, data: { errorCode: 'INVALID_RECIPE_IMAGE' } }), /JPEG|PNG|WebP/)
  assert.match(cookbookErrorMessage({ statusCode: 401 }), /Sitzung/)
  assert.match(cookbookErrorMessage({ statusCode: 403, data: { errorCode: 'MODULE_DISABLED' } }), /nicht aktiviert/)
  assert.match(cookbookErrorMessage({ statusCode: 409, data: { errorCode: 'SHOPPING_LIST_REVISION_CONFLICT' } }), /zwischenzeitlich geändert/)
  assert.match(cookbookErrorMessage({ statusCode: 413 }), /2 MB/)
})

test('shopping quick access compares the action key with an explicit collation', () => {
  const repository = readFileSync(new URL('../backend/Repositories/CookbookRepository.cs', import.meta.url), 'utf8')
  assert.match(repository, /l\.action_key = CAST\(a\.id AS CHAR\) COLLATE utf8mb4_unicode_ci/)
})

test('recipe list accepts shared recipes of other organizations with creator name', () => {
  const list = mapRecipeList({
    organizationId: ORG,
    recipes: [
      sampleRecipeDto({ createdByName: 'Mia Muster' }),
      sampleRecipeDto({ id: '7', organizationId: OTHER_ORG, createdByName: null }),
    ],
  }, ORG)
  assert.equal(list.recipes[0].createdByName, 'Mia Muster')
  assert.equal(list.recipes[1].organizationId, OTHER_ORG)
  assert.equal(list.recipes[1].createdByName, null)
  assert.equal(list.recipes[1].canEdit, false)
  assert.equal(mapRecipeDto(sampleRecipeDto({ canEdit: true }), ORG).canEdit, true)
  assert.equal(list.recipes[1].canDelete, false)
  assert.equal(mapRecipeDto(sampleRecipeDto({ canDelete: true }), ORG).canDelete, true)
  assert.throws(() => mapRecipeList({ organizationId: ORG, recipes: [sampleRecipeDto({ organizationId: '0' })] }, ORG))
  assert.throws(() => mapRecipeDto(sampleRecipeDto({ createdByName: 5 }), ORG))
})

test('recipe writes stay limited to the creator inside the owning organization', () => {
  const repository = readFileSync(new URL('../backend/Repositories/CookbookRepository.cs', import.meta.url), 'utf8')
  const lock = repository.slice(repository.indexOf('Task<string?> LockRecipeAsync('), repository.indexOf('Task EnsureRecipeExistsAsync('))
  assert.match(lock, /WHERE r\.organization_id = @org AND r\.id = @id AND r\.archived_at IS NULL FOR UPDATE/)
  assert.match(lock, /RECIPE_NOT_CREATOR/)
  assert.match(cookbookErrorMessage({ statusCode: 403, data: { errorCode: 'RECIPE_NOT_CREATOR' } }), /erstellt hat/)
})
