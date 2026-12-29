import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'
const require = createRequire(import.meta.url)
const ts = require('typescript')
const { outputText, diagnostics } = ts.transpileModule(readFileSync(new URL('../app/lib/materialHistory.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true }, reportDiagnostics: true,
})
assert.equal(diagnostics.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0)
const module = { exports: {} }
runInNewContext(outputText, { module, exports: module.exports, AbortController })
const { mapMaterialHistoryPage, createMaterialHistorySession } = module.exports
const scope = { userId: '2', organizationId: '10', materialId: 7 }
function event(id = '200', extra = {}) {
  return { id, action: 'Material.edit', actorName: 'Hannah Muster', createdAt: '2026-12-29T14:35:10.000000', changes: [], ...extra }
}
function page(entries = [event()], nextBeforeId = null, extra = {}) {
  return { organizationId: '10', materialId: 7, entries, nextBeforeId, ...extra }
}
function fixture() {
  let context = scope, state
  const requests = []
  const session = createMaterialHistorySession(() => context, (ctx, before, signal) => new Promise((resolve, reject) => {
    requests.push({ ctx, before, signal, resolve, reject })
  }), next => { state = next })
  return { ...session, requests, get state() { return state }, setContext: next => { context = next; session.invalidate() } }
}
const firstPage = page(Array.from({ length: 100 }, (_, i) => event(String(200 - i))), '101')

test('maps an audit event and preserves database wall-clock time and exact bigint ID', () => {
  const result = mapMaterialHistoryPage(page([event('18446744073709551615', { changes: [{field:'quantity',before:'1',after:'2'}] })]), scope, null)
  assert.equal(result.entries[0].id, '18446744073709551615')
  assert.equal(result.entries[0].text, 'Menge: 1 → 2')
  assert.equal(result.entries[0].date, '29.12.2026 · 14:35')
  assert.equal(result.entries[0].readonly, true)
})
test('old audit entries do not invent field changes or authors', () => {
  const entry = mapMaterialHistoryPage(page([event('1', {action:'Material.create',actorName:''})]), scope, null).entries[0]
  assert.equal(entry.title, 'Material angelegt'); assert.equal(entry.text, undefined); assert.equal(entry.author, 'Unbekannt')
})
test('rejects foreign organization and material responses', () => {
  assert.throws(() => mapMaterialHistoryPage(page([],null,{organizationId:'11'}),scope,null))
  assert.throws(() => mapMaterialHistoryPage(page([],null,{materialId:8}),scope,null))
})
test('rejects unknown fields, actions and duplicate entries', () => {
  for (const entries of [[event('1',{action:'User.edit'})], [event('1',{changes:[{field:'password',before:'x',after:'y'}]})], [event(),event()]]) {
    assert.throws(() => mapMaterialHistoryPage(page(entries),scope,null))
  }
})
test('cursor requires a full page and all IDs strictly precede the previous page', () => {
  assert.equal(mapMaterialHistoryPage(firstPage,scope,null).nextBeforeId,'101')
  assert.throws(() => mapMaterialHistoryPage(page([event()], '200'),scope,null))
  assert.throws(() => mapMaterialHistoryPage(page([event('101')]),scope,'101'))
})
test('older pages append and duplicate concurrent requests are prevented', async () => {
  const f=fixture(), initial=f.reload(); f.requests[0].resolve(firstPage); await initial
  const older=f.loadOlder(); await f.loadOlder(); assert.equal(f.requests.length,2)
  assert.equal(f.requests[1].before,'101'); f.requests[1].resolve(page([event('100')])); await older
  assert.equal(f.state.entries.length,101); assert.equal(f.state.nextBeforeId,null)
})
test('late data after changing materials or organizations is ignored', async () => {
  const f=fixture(), old=f.reload(); f.setContext({...scope,materialId:8,organizationId:'11'})
  const next=f.reload(); assert.equal(f.requests[0].signal.aborted,true)
  f.requests[1].resolve(page([],null,{organizationId:'11',materialId:8})); await next
  f.requests[0].resolve(firstPage); await old; assert.equal(f.state.entries.length,0)
})
test('permission loss on a later page clears previously loaded entries', async () => {
  const f=fixture(), initial=f.reload(); f.requests[0].resolve(firstPage); await initial
  const older=f.loadOlder(); f.requests[1].reject({statusCode:403}); await older
  assert.equal(f.state.status,'error'); assert.equal(f.state.entries.length,0); assert.equal(f.state.nextBeforeId,null)
})
test('no context means no request and invalidation clears in-flight state', async () => {
  const f=fixture(); f.setContext(null); await f.reload(); assert.equal(f.requests.length,0)
  f.setContext(scope); const pending=f.reload(); f.invalidate(); f.requests[0].resolve(firstPage); await pending
  assert.equal(f.state.status,'idle'); assert.equal(f.state.entries.length,0)
})
