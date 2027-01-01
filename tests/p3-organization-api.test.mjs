import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const source = readFileSync(new URL('../app/services/organizationApi.ts', import.meta.url), 'utf8')
function setup() {
  const calls = []
  const module = { exports: {} }
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  vm.runInNewContext(code, {
    module, exports: module.exports,
    require: () => ({ realtimeClientHeaders: () => ({ 'X-Test-Client': 'test' }) }),
    $fetch: (url, options) => { calls.push({ url, options }); return Promise.resolve({}) },
    encodeURIComponent,
  })
  return { api: module.exports.organizationApi, calls }
}
test('organization detail updates send the original snapshot and never retry writes', async () => {
  const { api, calls } = setup()
  const expected = { name: 'Old', slug: 'old', description: null }
  const body = { name: 'New', slug: 'new', description: 'Updated', expected }
  await api.updateDetails('18446744073709551615', body, 'platform')
  assert.equal(calls[0].url, '/api/platform/organizations/18446744073709551615')
  assert.equal(calls[0].options.method, 'PUT')
  assert.equal(calls[0].options.body, body)
  assert.equal(calls[0].options.retry, 0)
})
test('organization admins save through the routes of their own organization', async () => {
  const { api, calls } = setup()
  await api.updateDetails('42', {}, 'organization')
  await api.updateLogo('42', 'encoded', 'organization')
  await api.updateLogo('42', 'encoded', 'platform')
  assert.deepEqual(calls.map(call => call.url), [
    '/api/organizations/42/details', '/api/organizations/42/logo', '/api/platform/organizations/42/logo',
  ])
})
test('module updates send desired and expected state', async () => {
  const { api, calls } = setup()
  const settings = { material: false }
  const expected = { material: true }
  await api.updateModules('42', settings, expected)
  assert.equal(calls[0].options.body.settings, settings)
  assert.equal(calls[0].options.body.expected, expected)
  assert.equal(calls[0].options.retry, 0)
})
test('organization status mutations preserve expected status and all write calls disable retry', async () => {
  const { api, calls } = setup()
  await api.updateStatus('42', 'suspended', 'active')
  await api.create({ name: 'Example' })
  await api.updateLogo('42', 'encoded', 'platform')
  assert.equal(calls[0].options.body.expectedStatus, 'active')
  assert.ok(calls.every(call => call.options.retry === 0))
})
test('organization reads disable cache and retries', async () => {
  const { api, calls } = setup()
  await api.list()
  await api.getDetails('42')
  await api.getModules('42')
  assert.ok(calls.every(call => call.options.cache === 'no-store' && call.options.retry === 0))
})
