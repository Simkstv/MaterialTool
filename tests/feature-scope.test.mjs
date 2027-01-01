import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')
function load(relativePath, imports = {}, globals = {}) {
  const { outputText, diagnostics } = ts.transpileModule(readFileSync(new URL(relativePath, import.meta.url), 'utf8'), {
    fileName: relativePath, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true }, reportDiagnostics: true,
  })
  assert.equal(diagnostics?.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0)
  const module = { exports: {} }
  runInNewContext(outputText, { module, exports: module.exports, require: name => {
    if (!Object.hasOwn(imports, name)) throw new Error(`Unexpected import: ${name}`)
    return imports[name]
  }, ...globals })
  return module.exports
}
const policy = load('../app/lib/featureScope.ts')
const { featureScopeKey: key } = policy
function fixture() {
  const user = { value: { id: '1' } }, activeOrganization = { value: { id: '10' } }
  const route = { path: '/actions/alpha', params: { id: 'alpha' } }
  const states = new Map(), storage = new Map()
  const ref = value => ({ value })
  function get(map, key, initial) {
    if (!map.has(key)) map.set(key, ref(initial()))
    return map.get(key)
  }
  const helpers = load('../app/composables/useScopedFeatureState.ts', {
    vue: { ref }, '@vueuse/core': { useLocalStorage: (key, value) => get(storage, key, () => value) },
    '@/lib/featureScope': policy,
    '@/composables/useCurrentUser': { useCurrentUser: () => ({ user, activeOrganization }) },
  }, { useState: (key, initial) => get(states, key, initial), useRoute: () => route })
  return { ...helpers, user, activeOrganization, route, states, storage }
}
test('no authenticated membership means no shared key', () => {
  assert.equal(key('recipes', '', '10'), null)
  assert.equal(key('recipes', '1', null), null)
  assert.equal(key('planer', '1', '10', null), null)
})
test('tuple keys cannot collide through separators', () => {
  assert.notEqual(key('recipes', '1:2', '3'), key('recipes', '1', '2:3'))
  assert.notEqual(key('recipes', '1', '2'), key('recipes', '1', '2', 'null'))
})
test('same scope shares state, different organization does not', () => {
  const f = fixture(), init = () => []
  const a = f.useScopedFeatureState('recipes', init)
  a.value.push('A')
  assert.equal(f.useScopedFeatureState('recipes', init), a)
  f.activeOrganization.value = { id: '20' }
  const b = f.useScopedFeatureState('recipes', init)
  assert.equal(b.value.length, 0)
  a.value.push('late callback')
  assert.equal(b.value.length, 0)
  f.activeOrganization.value = { id: '10' }
  assert.equal(f.useScopedFeatureState('recipes', init), a)
})
test('different users never use same local state', () => {
  const f = fixture()
  f.useScopedFeatureState('recipes', () => []).value.push('A')
  f.user.value.id = '2'
  assert.equal(f.useScopedFeatureState('recipes', () => []).value.length, 0)
})
test('action IDs and explicit action lookup from other pages are isolated', () => {
  const f = fixture(), init = () => []
  const a = f.useScopedFeatureState('shopping-lists', init, { action: true })
  a.value.push('alpha')
  f.route.path = '/actions/beta'; f.route.params.id = 'beta'
  assert.equal(f.useScopedFeatureState('shopping-lists', init, { action: true }).value.length, 0)
  f.route.path = '/tasks'; f.route.params = {}
  assert.equal(f.useScopedFeatureState('shopping-lists', init, { action: true, actionId: 'alpha' }), a)
  assert.notEqual(f.useScopedFeatureState('shopping-lists', init, { action: true }), a)
})
test('storage is scoped by account and organization, without legacy imports', () => {
  const f = fixture(), init = () => []
  const a = f.useScopedFeatureStorage('favorite-actions', init)
  a.value.push('first')
  f.activeOrganization.value = { id: '20' }
  assert.equal(f.useScopedFeatureStorage('favorite-actions', init).value.length, 0)
  f.activeOrganization.value = { id: '10' }; f.user.value.id = '2'
  assert.equal(f.useScopedFeatureStorage('favorite-actions', init).value.length, 0)
  f.activeOrganization.value = null
  f.useScopedFeatureStorage('favorite-actions', init).value.push('no membership')
  assert.equal(f.storage.size, 3)
})
