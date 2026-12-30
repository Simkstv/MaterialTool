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
    require: (name) => {
      if (!(name in imports)) throw new Error(`Unexpected import: ${name}`)
      return imports[name]
    },
  })
  return module.exports
}

const materialRead = load('../app/lib/materialRead.ts')
const materialWrite = load('../app/lib/materialWrite.ts')
const {
  materialPresetsPath,
  mapMaterialPresetCatalog,
  toMaterialSetPresets,
  validMaterialPresetCatalogWrite,
  materialPresetCatalogWriteError,
  createMaterialPresetReadSession,
} = load('../app/lib/materialPresetCatalog.ts', {
  '@/lib/materialRead': materialRead,
  '@/lib/materialWrite': materialWrite,
})

const orgId = '9007199254740993123' // exceeds Number.MAX_SAFE_INTEGER

function validSnapshot(overrides = {}) {
  return {
    organizationId: orgId,
    presets: [
      {
        id: 1,
        organizationId: orgId,
        name: 'Kothe',
        category: 'zelt',
        revision: 2,
        items: [
          { id: 10, name: 'Kothenblatt', amount: 4, isPool: false },
          { id: 11, name: 'Heringe (Stahl)', amount: 12, isPool: true },
        ],
      },
      {
        id: 2,
        organizationId: orgId,
        name: 'Küchen-Kiste',
        category: 'kueche',
        revision: 1,
        items: [
          { id: 20, name: 'Gaskocher', amount: 1, isPool: false },
        ],
      },
    ],
    ...overrides,
  }
}

test('materialPresetsPath validates BIGINT decimal organization IDs strictly', () => {
  assert.equal(materialPresetsPath(orgId), `/api/organizations/${orgId}/material-presets`)
  assert.equal(
    materialPresetsPath('18446744073709551615'),
    '/api/organizations/18446744073709551615/material-presets',
  )
  for (const bad of ['', '0', '01', '-5', '18446744073709551616', '12/34', 'abc', '1.0']) {
    assert.throws(() => materialPresetsPath(bad))
  }
})

test('mapMaterialPresetCatalog maps valid DB response and converts to MaterialSetPreset', () => {
  const snapshot = mapMaterialPresetCatalog(validSnapshot(), orgId)
  assert.equal(snapshot.organizationId, orgId)
  assert.equal(snapshot.presets.length, 2)
  assert.equal(snapshot.presets[0].revision, 2)
  assert.deepEqual(JSON.parse(JSON.stringify(snapshot.presets[0].items[1])), {
    id: 11,
    name: 'Heringe (Stahl)',
    amount: 12,
    isPool: true,
  })

  const uiPresets = toMaterialSetPresets(snapshot.presets)
  assert.equal(uiPresets[0].id, '1')
  assert.equal(uiPresets[0].items[0].id, '10')
  assert.equal(uiPresets[0].items[1].isPool, true)
})

test('mapMaterialPresetCatalog keeps empty DB response empty without mock fallback', () => {
  const snapshot = mapMaterialPresetCatalog({ organizationId: orgId, presets: [] }, orgId)
  assert.deepEqual(snapshot.presets, [])
  assert.deepEqual(toMaterialSetPresets(snapshot.presets), [])
})

test('mapMaterialPresetCatalog rejects cross-org responses and malformed entries', () => {
  assert.throws(() => mapMaterialPresetCatalog(validSnapshot({ organizationId: '999' }), orgId))

  const crossOrgPreset = validSnapshot()
  crossOrgPreset.presets[1].organizationId = '999'
  assert.throws(() => mapMaterialPresetCatalog(crossOrgPreset, orgId))

  const dupPreset = validSnapshot()
  dupPreset.presets[1].id = dupPreset.presets[0].id
  assert.throws(() => mapMaterialPresetCatalog(dupPreset, orgId))

  const dupItem = validSnapshot()
  dupItem.presets[0].items[1].id = dupItem.presets[0].items[0].id
  assert.throws(() => mapMaterialPresetCatalog(dupItem, orgId))

  const badRevision = validSnapshot()
  badRevision.presets[0].revision = 0
  assert.throws(() => mapMaterialPresetCatalog(badRevision, orgId))

  const badCategory = validSnapshot()
  badCategory.presets[0].category = 'unknown'
  assert.throws(() => mapMaterialPresetCatalog(badCategory, orgId))

  const emptyItems = validSnapshot()
  emptyItems.presets[0].items = []
  assert.throws(() => mapMaterialPresetCatalog(emptyItems, orgId))

  const tooManyItems = validSnapshot()
  tooManyItems.presets[0].items = Array.from({ length: 51 }, (_, i) => ({
    id: i + 1,
    name: `Teil ${i + 1}`,
    amount: 1,
    isPool: false,
  }))
  assert.throws(() => mapMaterialPresetCatalog(tooManyItems, orgId))

  const zeroAmount = validSnapshot()
  zeroAmount.presets[0].items[0].amount = 0
  assert.throws(() => mapMaterialPresetCatalog(zeroAmount, orgId))

  const controlName = validSnapshot()
  controlName.presets[0].name = 'Kothe\nBad'
  assert.throws(() => mapMaterialPresetCatalog(controlName, orgId))

  const nonBoolPool = validSnapshot()
  nonBoolPool.presets[0].items[0].isPool = 'false'
  assert.throws(() => mapMaterialPresetCatalog(nonBoolPool, orgId))
})

test('validMaterialPresetCatalogWrite enforces field bounds and revision matching', () => {
  const createPayload = {
    name: 'Jurte',
    category: 'zelt',
    items: [{ name: 'Jurtendach', amount: 1, isPool: false }],
  }
  assert.equal(validMaterialPresetCatalogWrite(createPayload), true)
  assert.equal(validMaterialPresetCatalogWrite({ ...createPayload, revision: 1 }), false)
  assert.equal(validMaterialPresetCatalogWrite({ ...createPayload, name: ' ' }), false)
  assert.equal(validMaterialPresetCatalogWrite({ ...createPayload, name: 'x'.repeat(136) }), false)
  assert.equal(validMaterialPresetCatalogWrite({ ...createPayload, name: 'Jurte\t1' }), false)
  assert.equal(validMaterialPresetCatalogWrite({ ...createPayload, category: 'bad' }), false)
  assert.equal(validMaterialPresetCatalogWrite({ ...createPayload, items: [] }), false)
  assert.equal(
    validMaterialPresetCatalogWrite({
      ...createPayload,
      items: [{ name: 'x'.repeat(151), amount: 1, isPool: false }],
    }),
    false,
  )
  assert.equal(
    validMaterialPresetCatalogWrite({
      ...createPayload,
      items: [{ name: 'Dach', amount: 0, isPool: false }],
    }),
    false,
  )

  const existing = {
    id: 5,
    organizationId: orgId,
    name: 'Jurte',
    category: 'zelt',
    revision: 3,
    items: [{ id: 1, name: 'Jurtendach', amount: 1, isPool: false }],
  }
  assert.equal(validMaterialPresetCatalogWrite({ ...createPayload, revision: 3 }, existing), true)
  assert.equal(validMaterialPresetCatalogWrite({ ...createPayload, revision: 2 }, existing), false)
  assert.equal(validMaterialPresetCatalogWrite(createPayload, existing), false)
})

test('materialPresetCatalogWriteError returns German user-facing messages', () => {
  assert.match(materialPresetCatalogWriteError({ statusCode: 400 }), /Vorlagenname/)
  assert.match(materialPresetCatalogWriteError({ statusCode: 401 }), /Sitzung/)
  assert.match(materialPresetCatalogWriteError({ statusCode: 403 }), /Berechtigung/)
  assert.match(materialPresetCatalogWriteError({ statusCode: 404 }), /nicht mehr verfügbar/)
  assert.match(materialPresetCatalogWriteError({ statusCode: 409 }), /zwischenzeitlich geändert/)
  assert.match(materialPresetCatalogWriteError({ statusCode: 500 }), /Speicherstatus unklar/)
})

test('createMaterialPresetReadSession handles ready, empty, error, and cross-org responses', async () => {
  let context = { userId: 'u-1', organizationId: orgId }
  let state = null
  let session = createMaterialPresetReadSession(
    () => context,
    async () => validSnapshot(),
    (next) => { state = next },
  )
  await session.load()
  assert.equal(state.status, 'ready')
  assert.equal(state.presets.length, 2)
  assert.equal(state.entries.length, 2)

  session = createMaterialPresetReadSession(
    () => context,
    async () => ({ organizationId: orgId, presets: [] }),
    (next) => { state = next },
  )
  await session.load()
  assert.equal(state.status, 'ready')
  assert.deepEqual(state.presets, [])

  session = createMaterialPresetReadSession(
    () => context,
    async () => validSnapshot({ organizationId: '123' }),
    (next) => { state = next },
  )
  await session.load()
  assert.equal(state.status, 'error')
  assert.equal(state.presets.length, 0)

  session = createMaterialPresetReadSession(
    () => context,
    async () => { throw { statusCode: 403 } },
    (next) => { state = next },
  )
  await session.load()
  assert.equal(state.status, 'error')
  assert.match(state.error, /keinen Zugriff/)

  let called = false
  context = null
  session = createMaterialPresetReadSession(
    () => context,
    async () => { called = true; return validSnapshot() },
    (next) => { state = next },
  )
  await session.load()
  assert.equal(called, false)
  assert.equal(state.status, 'idle')
})

test('createMaterialPresetReadSession ignores stale responses after org or user switch', async () => {
  let context = { userId: 'u-1', organizationId: '100' }
  const states = []
  let resolveFirst
  let resolveSecond
  let abortedFirst = false
  let call = 0

  const session = createMaterialPresetReadSession(
    () => context,
    (_org, signal) => new Promise((resolve) => {
      call++
      if (call === 1) {
        signal.addEventListener('abort', () => { abortedFirst = true })
        resolveFirst = resolve
      } else {
        resolveSecond = resolve
      }
    }),
    (next) => { states.push(next) },
  )

  const firstLoad = session.load()
  context = { userId: 'u-1', organizationId: '200' }
  const secondLoad = session.load()
  assert.equal(abortedFirst, true)

  resolveSecond({
    organizationId: '200',
    presets: [{
      id: 2,
      organizationId: '200',
      name: 'Org 200',
      category: 'tools',
      revision: 1,
      items: [{ id: 1, name: 'Hammer', amount: 1, isPool: false }],
    }],
  })
  await secondLoad

  resolveFirst({
    organizationId: '100',
    presets: [{
      id: 1,
      organizationId: '100',
      name: 'Org 100',
      category: 'zelt',
      revision: 1,
      items: [{ id: 1, name: 'Blatt', amount: 4, isPool: false }],
    }],
  })
  await firstLoad

  assert.equal(states.at(-1).status, 'ready')
  assert.equal(states.at(-1).presets[0].name, 'Org 200')

  // Switching user invalidates late resolutions
  let resolveThird
  const session2 = createMaterialPresetReadSession(
    () => context,
    () => new Promise((resolve) => { resolveThird = resolve }),
    (next) => { states.push(next) },
  )
  const thirdLoad = session2.load()
  context = { userId: 'u-2', organizationId: '200' }
  session2.invalidate()
  resolveThird({
    organizationId: '200',
    presets: [{
      id: 3,
      organizationId: '200',
      name: 'Stale User',
      category: 'zelt',
      revision: 1,
      items: [{ id: 1, name: 'Blatt', amount: 1, isPool: false }],
    }],
  })
  await thirdLoad
  assert.equal(states.at(-1).status, 'idle')
  assert.equal(states.at(-1).presets.length, 0)
})
