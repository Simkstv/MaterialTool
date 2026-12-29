import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const { outputText, diagnostics } = ts.transpileModule(readFileSync(new URL('../app/lib/materialWrite.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true },
  reportDiagnostics: true,
})
assert.equal(diagnostics?.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0)
const module = { exports: {} }
runInNewContext(outputText, { module, exports: module.exports })
const { validMaterialWrite, createMaterialWriteSession, materialRevisionQuery, isMaterialRevision, materialWriteError } = module.exports
const valid = { name: 'Kochtopf', category: 'kueche', location: 'Regal 2', quantity: 0, status: 'Leer' }
function fixture() {
  let key = 'user1/org1', reloads = 0
  const busy = []
  const session = createMaterialWriteSession(() => key, async () => { reloads++ }, value => busy.push(value))
  return { ...session, setKey: next => { key = next; session.invalidate() }, reloads: () => reloads, busy }
}
function deferred() {
  let resolve, reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

test('valid input accepts zero stock and uint boundaries', () => {
  assert.equal(validMaterialWrite(valid), true)
  assert.equal(validMaterialWrite({ ...valid, quantity: 4294967295 }), true)
  for (const quantity of [-1, 0.5, 4294967296, NaN]) assert.equal(validMaterialWrite({ ...valid, quantity }), false)
})
test('reject invalid names, location, categories and status', () => {
  for (const invalid of [{name:''}, {name:'a'.repeat(151)}, {name:'a\u0000'}, {location:' '}, {location:'a'.repeat(256)}, {category:'unknown'}, {status:'unknown'}]) {
    assert.equal(validMaterialWrite({ ...valid, ...invalid }), false)
  }
})
test('successful mutation reloads and releases busy state', async () => {
  const f = fixture()
  assert.equal((await f.run(async () => {})).status, 'success')
  assert.equal(f.reloads(), 1)
  assert.deepEqual(f.busy, [true, false])
})
test('duplicate submission is blocked', async () => {
  const f = fixture(), d = deferred()
  const first = f.run(() => d.promise)
  assert.equal((await f.run(() => { assert.fail('duplicate write') })).status, 'stale')
  d.resolve(); assert.equal((await first).status, 'success')
  assert.equal(f.reloads(), 1)
})
test('late success after organization change is discarded', async () => {
  const f = fixture(), d = deferred(), p = f.run(() => d.promise)
  f.setKey('user1/org2'); d.resolve()
  assert.equal((await p).status, 'stale')
  assert.equal(f.reloads(), 0)
})
test('late failure after switching away and back is discarded', async () => {
  const f = fixture(), d = deferred(), p = f.run(() => d.promise)
  f.setKey('user2/org1'); f.setKey('user1/org1'); d.reject({ statusCode: 403 })
  assert.equal((await p).status, 'stale')
  assert.equal(f.reloads(), 0)
})
test('denied and uncertain writes reload but never retry', async () => {
  const f = fixture(); let requests = 0
  const denied = await f.run(async () => { requests++; throw { statusCode: 403 } })
  assert.equal(denied.status, 'error'); assert.match(denied.message, /Berechtigung/)
  const uncertain = await f.run(async () => { requests++; throw new Error('network error') })
  assert.equal(uncertain.status, 'error'); assert.match(uncertain.message, /Speicherstatus unklar/)
  assert.equal(requests, 2); assert.equal(f.reloads(), 2)
})
test('no organization means no write', async () => {
  const f = fixture(); f.setKey(null)
  assert.equal((await f.run(() => { assert.fail('unauthorized write') })).status, 'stale')
})


test('revision query requires an exact positive uint revision', () => {
  for (const revision of [1, 17, 4294967295]) {
    assert.equal(isMaterialRevision(revision), true)
    assert.equal(materialRevisionQuery(revision).revision, revision)
  }
  for (const revision of [undefined, null, 0, -1, 1.1, '1', 4294967296, NaN]) {
    assert.equal(isMaterialRevision(revision), false)
    assert.throws(() => materialRevisionQuery(revision))
  }
})
test('revision conflicts remain distinct from container validation conflicts', () => {
  assert.match(materialWriteError({ statusCode: 409, data: { errorCode: 'MATERIAL_REVISION_CONFLICT' } }), /zwischenzeitlich/)
  assert.match(materialWriteError({ statusCode: 409, data: { errorCode: 'MATERIAL_HAS_CHILDREN' } }), /Containerzuordnung/)
})
test('a revision conflict reloads once without retrying the stale write', async () => {
  const f = fixture(); let requests = 0
  const result = await f.run(async () => { requests++; throw { statusCode: 409, data: { errorCode: 'MATERIAL_REVISION_CONFLICT' } } })
  assert.equal(result.status, 'error')
  assert.match(result.message, /zwischenzeitlich/)
  assert.equal(requests, 1)
  assert.equal(f.reloads(), 1)
})
