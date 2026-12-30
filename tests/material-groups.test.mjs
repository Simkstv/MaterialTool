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
  runInNewContext(outputText, { module, exports: module.exports, AbortController, require: name => {
    if (!(name in imports)) throw Error(name)
    return imports[name]
  } })
  return module.exports
}
const write = load('../app/lib/materialWrite.ts')
const read = load('../app/lib/materialRead.ts')
const { materialGroupsPath, mapGroupDto, upsertGroupInSnapshot, mapGroupSnapshot, groupDraft, validGroupWrite, materialGroupSummary,
  createGroupReadSession, groupWriteError } = load('../app/lib/materialGroups.ts', {
  '@/lib/materialRead': read, '@/lib/materialWrite': write,
})
const org = '18446744073709551615'
const material = (id = 1, extra = {}) => ({ id, organizationId: org, name: `Material ${id}`, category: 'zelt',
  location: 'Keller', quantity: 6, status: 'Im Lager', inventoryNumber: `VP-${org}-${id}`,
  isContainer: false, archived: false, ...extra })
const group = (extra = {}) => ({ id: 1, organizationId: org, name: 'Jurte', category: 'zelt', notes: '',
  isLocked: false, lockReason: null, revision: 1, items: [{ materialId: 1, amount: 4 }], ...extra })
const snapshot = (extra = {}) => ({ organizationId: org, groups: [group()], catalog: [material()], ...extra })
const byId = items => new Map(items.map(item => [item.id, item]))
function deferred() { let resolve, reject; const promise = new Promise((ok, no) => { resolve = ok; reject = no }); return { promise, resolve, reject } }
function reader() {
  let context = { userId: '1', organizationId: org }, state
  const requests = []
  const session = createGroupReadSession(() => context, (id, signal) => {
    const d = deferred(); requests.push({ ...d, id, signal }); return d.promise
  }, next => { state = next })
  return { ...session, requests, setContext: next => { context = next }, get state() { return state } }
}

test('BIGINT organization path remains exact; malformed IDs fail closed', () => {
  assert.equal(materialGroupsPath(org), `/api/organizations/${org}/material-groups`)
  for (const id of ['0', '01', '-1', '1/2', '18446744073709551616']) assert.throws(() => materialGroupsPath(id))
})
test('valid snapshot and archived references are preserved without invented data', () => {
  const mapped = mapGroupSnapshot(snapshot({ catalog: [material(1, { archived: true })] }), org)
  assert.equal(mapped.groups[0].items[0].amount, 4)
  assert.equal(mapped.catalog[0].archived, true)
})
test('reject foreign organization records at all levels', () => {
  for (const s of [snapshot({ organizationId: '2' }), snapshot({ groups: [group({ organizationId: '2' })] }),
    snapshot({ catalog: [material(1, { organizationId: '2' })] })]) assert.throws(() => mapGroupSnapshot(s, org))
})
test('reject duplicate IDs, broken references, zero quantities and malformed status', () => {
  for (const s of [snapshot({ groups: [group(), group()] }), snapshot({ catalog: [material(), material()] }),
    snapshot({ groups: [group({ items: [{ materialId: 99, amount: 1 }] })] }),
    snapshot({ groups: [group({ items: [{ materialId: 1, amount: 0 }] })] }),
    snapshot({ groups: [group({ items: [{ materialId: 1, amount: 1 }, { materialId: 1, amount: 1 }] })] }),
    snapshot({ catalog: [material(1, { status: 'Unbekannt' })] })]) assert.throws(() => mapGroupSnapshot(s, org))
})
test('draft copies rather than mutating saved references and supports empty groups', () => {
  const original = group(), draft = groupDraft(original)
  draft.items[0].amount = 2
  assert.equal(original.items[0].amount, 4)
  assert.equal(validGroupWrite(draft, [material()], original), true)
  assert.equal(validGroupWrite({ ...groupDraft(), name: 'Neue Gruppe' }, []), true)
})
test('validation rejects invalid data, duplicate references and stale revision', () => {
  const original = group(), draft = groupDraft(original)
  for (const patch of [{ name: ' ' }, { name: 'x'.repeat(151) }, { category: 'unknown' }, { notes: 'x'.repeat(2001) },
    { lockReason: 'x\u0000' }, { revision: 2 }, { items: [{ materialId: 1, amount: -1 }] },
    { items: [{ materialId: 1, amount: 4294967296 }] }, { items: [{ materialId: 2, amount: 1 }] },
    { items: [...draft.items, ...draft.items] }]) assert.equal(validGroupWrite({ ...draft, ...patch }, [material()], original), false)
})
test('archived links can be retained unchanged or removed but not added or increased', () => {
  const original = group(), draft = groupDraft(original), catalog = [material(1, { archived: true })]
  assert.equal(validGroupWrite(draft, catalog, original), true)
  assert.equal(validGroupWrite({ ...draft, items: [] }, catalog, original), true)
  assert.equal(validGroupWrite({ ...draft, items: [{ materialId: 1, amount: 5 }] }, catalog, original), false)
  assert.equal(validGroupWrite({ ...groupDraft(), name: 'Neu', items: draft.items }, catalog), false)
})
test('aggregate status counts each material once, with shortage, defects and lock priority', () => {
  const g = group({ items: [{ materialId: 1, amount: 7 }, { materialId: 2, amount: 1 }] })
  let summary = materialGroupSummary(g, byId([material(1, { status: 'Beschädigt' }), material(2, { archived: true })]))
  assert.equal(summary.label, 'Mit Mängeln'); assert.equal(summary.issueCount, 2); assert.equal(summary.shortages, 2)
  summary = materialGroupSummary({ ...g, isLocked: true }, byId([material(1), material(2)]))
  assert.equal(summary.label, 'Gesperrt'); assert.equal(summary.shortages, 1)
})
test('healthy, empty, missing, away and depleted materials are distinguished', () => {
  assert.equal(materialGroupSummary(group(), byId([material()])).label, 'Im Lager')
  assert.equal(materialGroupSummary(group({ items: [] }), new Map()).label, 'Ohne Material')
  assert.equal(materialGroupSummary(group(), new Map()).label, 'Unvollständig')
  for (const status of ['Leer', 'Verbraucht']) assert.equal(materialGroupSummary(group(), byId([material(1, { status })])).label, 'Unvollständig')
  assert.equal(materialGroupSummary(group(), byId([material(1, { status: 'Außer Haus' })])).label, 'Außer Haus')
  assert.equal(materialGroupSummary(group(), byId([material(1, { status: 'In Reparatur' })])).label, 'Überprüfen')
})
test('no organization context does not issue a request', async () => {
  const f = reader(); f.setContext(null); await f.load()
  assert.equal(f.requests.length, 0); assert.equal(f.state.snapshot, null)
})
test('late response after organization change cannot publish old group data', async () => {
  const f = reader(), a = f.load(); f.setContext({ userId: '1', organizationId: '2' }); const b = f.load()
  assert.equal(f.requests[0].signal.aborted, true)
  f.requests[1].resolve({ organizationId: '2', groups: [], catalog: [] }); await b
  f.requests[0].resolve(snapshot()); await a; assert.equal(f.state.snapshot.organizationId, '2')
})
test('account change and denied requests clear previous data', async () => {
  const f = reader(), a = f.load(); f.requests[0].resolve(snapshot()); await a
  const b = f.load(); f.setContext({ userId: '2', organizationId: org }); const c = f.load()
  f.requests[2].reject({ statusCode: 403 }); await c
  f.requests[1].resolve(snapshot()); await b
  assert.equal(f.state.status, 'error'); assert.equal(f.state.snapshot, null)
})
test('scope disposal ignores late data; group conflicts use group-specific messages', async () => {
  const f = reader(), a = f.load(); f.invalidate(); f.requests[0].resolve(snapshot()); await a
  assert.equal(f.state.status, 'idle'); assert.equal(f.state.snapshot, null)
  assert.match(groupWriteError({ statusCode: 409 }), /zwischenzeitlich/)
})
test('reused write session maps group conflict and does not retry', async () => {
  let requests = 0, reloads = 0
  const session = write.createMaterialWriteSession(() => '1/2', async () => { reloads++ }, () => {}, groupWriteError)
  const result = await session.run(async () => { requests++; throw { statusCode: 409 } })
  assert.equal(result.status, 'error'); assert.match(result.message, /zwischenzeitlich/)
  assert.equal(requests, 1); assert.equal(reloads, 1)
})
test('mapGroupDto and upsertGroupInSnapshot patch a single group without replacing others', () => {
  const original = snapshot({ groups: [group({ id: 1, name: 'Jurte 1' }), group({ id: 2, name: 'Kothe 1', items: [] })] })
  const mapped = mapGroupDto(group({ id: 2, name: 'Kothe 1', revision: 2, items: [{ materialId: 1, amount: 2 }] }), org, new Set([1]))
  const patched = upsertGroupInSnapshot(original, mapped)
  assert.equal(patched.groups.length, 2)
  assert.equal(patched.groups[0], original.groups[0])
  assert.equal(patched.groups[1].revision, 2)
  assert.equal(patched.groups[1].items[0].amount, 2)
  assert.equal(original.groups[1].revision, 1)
  assert.throws(() => mapGroupDto(group({ organizationId: '2' }), org, new Set([1])))
  assert.throws(() => mapGroupDto(group({ items: [{ materialId: 99, amount: 1 }] }), org, new Set([1])))
})
test('write session can skip reload when caller patches the returned record in place', async () => {
  let reloads = 0
  const session = write.createMaterialWriteSession(() => '1/2', async () => { reloads++ }, () => {}, groupWriteError)
  const ok = await session.run(async () => {}, { shouldReload: result => result.status !== 'success' })
  assert.equal(ok.status, 'success'); assert.equal(reloads, 0)
  const fail = await session.run(async () => { throw { statusCode: 409 } }, { shouldReload: result => result.status !== 'success' })
  assert.equal(fail.status, 'error'); assert.equal(reloads, 1)
})
