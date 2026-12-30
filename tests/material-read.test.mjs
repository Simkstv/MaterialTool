import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const module = { exports: {} }
const { outputText, diagnostics } = ts.transpileModule(readFileSync(new URL('../app/lib/materialRead.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true },
  reportDiagnostics: true,
})
assert.equal(diagnostics.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0)
runInNewContext(outputText, { module, exports: module.exports, AbortController })
const { materialListPath, mapMaterialInventory, createMaterialReadSession } = module.exports

function material(organizationId = 10, extra = {}) {
  return { id: 1, revision: 1, organizationId, parentId: null, name: 'Kothe', quantity: 1, targetQuantity: null,
    category: 'zelt', subCategory: null, location: 'Keller', status: 'Im Lager', isContainer: false,
    inventoryNumber: null, archivedAt: null, children: [], ...extra }
}
function deferred() {
  let resolve, reject
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail })
  return { promise, resolve, reject }
}
function fixture() {
  let context = { userId: '1', organizationId: '10' }
  const states = [], requests = []
  const session = createMaterialReadSession(() => context, (id, signal) => {
    const d = deferred(); requests.push({ ...d, id, signal }); return d.promise
  }, state => states.push(state))
  return { ...session, states, requests, setContext: next => { context = next }, get state() { return states.at(-1) } }
}

test('organization path uses exact unsigned BIGINT text and rejects invalid IDs', () => {
  assert.equal(materialListPath('18446744073709551615'), '/api/organizations/18446744073709551615/materials')
  for (const id of ['', '0', '-1', '1/2', '01', '18446744073709551616']) assert.throws(() => materialListPath(id))
})
test('maps an actual nested inventory and does not invent an inventory number or log', () => {
  const result = mapMaterialInventory([material(10, { isContainer: true, children: [material(10, { id: 2, parentId: 1 })] })], '10')
  assert.equal(result[0].children[0].id, 2)
  assert.equal(result[0].inventoryNumber, undefined)
  assert.equal(result[0].logEntries, undefined)
})
test('rejects cross-organization records, including nested records', () => {
  assert.throws(() => mapMaterialInventory([material(20)], '10'))
  assert.throws(() => mapMaterialInventory([material(10, { children: [material(20, { id: 2, parentId: 1 })] })], '10'))
})
test('invalid statuses, duplicate IDs and imprecise numeric organization IDs fail closed', () => {
  assert.throws(() => mapMaterialInventory([material(10, { status: 'unbekannt' })], '10'))
  assert.throws(() => mapMaterialInventory([material(), material()], '10'))
  assert.throws(() => mapMaterialInventory([material(9007199254740992)], '9007199254740992'))
})
test('no membership means no network request', async () => {
  const f = fixture(); f.setContext(null); await f.load()
  assert.equal(f.requests.length, 0); assert.equal(f.state.status, 'error'); assert.equal(f.state.items.length, 0)
})
test('late success from another organization cannot overwrite a newer response', async () => {
  const f = fixture(); const old = f.load()
  f.setContext({ userId: '1', organizationId: '20' }); const next = f.load()
  assert.equal(f.requests[0].signal.aborted, true)
  f.requests[1].resolve([material(20, { name: 'Neu' })]); await next
  f.requests[0].resolve([material(10, { name: 'Alt' })]); await old
  assert.equal(f.state.items[0].name, 'Neu')
})
test('late failure from previous account does not replace newer data', async () => {
  const f = fixture(); const old = f.load()
  f.setContext({ userId: '2', organizationId: '10' }); const next = f.load()
  f.requests[1].resolve([material()]); await next
  f.requests[0].reject({ statusCode: 403 }); await old
  assert.equal(f.state.status, 'ready')
})
test('403 clears data instead of falling back to demo values', async () => {
  const f = fixture(); const first = f.load(); f.requests[0].resolve([material()]); await first
  const next = f.load(); assert.equal(f.state.items.length, 0)
  f.requests[1].reject({ statusCode: 403 }); await next
  assert.equal(f.state.status, 'error'); assert.equal(f.state.items.length, 0)
  assert.match(f.state.error, /keinen Zugriff/)
})
test('unmount or scope invalidation aborts request and ignores its late response', async () => {
  const f = fixture(); const old = f.load(); f.invalidate()
  assert.equal(f.requests[0].signal.aborted, true)
  f.requests[0].resolve([material()]); await old
  assert.equal(f.state.status, 'idle'); assert.equal(f.state.items.length, 0)
})


test('maps the original revision for each material including nested children', () => {
  const root = material(10, { revision: 7, isContainer: true, children: [material(10, { id: 2, parentId: 1, revision: 19 })] })
  const result = mapMaterialInventory([root], '10')
  assert.equal(result[0].revision, 7)
  assert.equal(result[0].children[0].revision, 19)
})
test('rejects missing or invalid revisions rather than allowing unversioned writes', () => {
  for (const revision of [undefined, null, 0, -1, 1.5, '1', 4294967296]) {
    assert.throws(() => mapMaterialInventory([material(10, { revision })], '10'))
    assert.throws(() => mapMaterialInventory([material(10, { isContainer: true, children: [material(10, { id: 2, parentId: 1, revision })] })], '10'))
  }
})

test('maps optional lastChecked metadata and rejects invalid shapes', () => {
  const withCheck = mapMaterialInventory([
    material(10, { lastChecked: { date: '2026-12-29T14:30:00.000000', by: 'Anna Muster', source: 'return' } }),
  ], '10')
  assert.deepEqual({ ...withCheck[0].lastChecked }, {
    date: '2026-12-29T14:30:00.000000',
    by: 'Anna Muster',
    source: 'return',
  })

  const withoutCheck = mapMaterialInventory([material(10, { lastChecked: null })], '10')
  assert.equal(withoutCheck[0].lastChecked, undefined)

  assert.throws(() => mapMaterialInventory([
    material(10, { lastChecked: { date: '2026-12-29T14:30:00', by: null, source: 'unknown' } }),
  ], '10'))
})
