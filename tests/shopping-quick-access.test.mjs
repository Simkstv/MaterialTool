import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const moduleObj = { exports: {} }
const { outputText, diagnostics } = ts.transpileModule(
  readFileSync(new URL('../app/lib/shoppingQuickAccess.ts', import.meta.url), 'utf8'),
  {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true },
    reportDiagnostics: true,
  },
)
assert.equal(diagnostics.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0)
runInNewContext(outputText, { module: moduleObj, exports: moduleObj.exports, AbortController })

const { parseIsoDateParts, buildShoppingListUrl, createShoppingQuickAccessSession } = moduleObj.exports

function deferred() {
  let resolve, reject
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail })
  return { promise, resolve, reject }
}

function fixture() {
  let context = { userId: '1', organizationId: '10' }
  const states = []
  const requests = []
  const session = createShoppingQuickAccessSession(
    () => context,
    (organizationId, signal) => {
      const d = deferred()
      requests.push({ ...d, organizationId, signal })
      return d.promise
    },
    state => states.push(state),
  )
  return {
    ...session,
    states,
    requests,
    setContext(next) { context = next },
    get state() { return states.at(-1) },
  }
}

test('parseIsoDateParts accepts valid dates and rejects impossible calendar dates', () => {
  assert.deepEqual({ ...parseIsoDateParts('2026-12-30') }, { year: 2026, month: 12, day: 30 })
  assert.equal(parseIsoDateParts('2026-02-30'), null)
  assert.equal(parseIsoDateParts('2026-13-01'), null)
  assert.equal(parseIsoDateParts('30.12.2026'), null)
})

test('buildShoppingListUrl encodes action ID cleanly', () => {
  assert.equal(buildShoppingListUrl('42'), '/actions/42?tab=shoppinglist')
  assert.equal(buildShoppingListUrl('a/b'), '/actions/a%2Fb?tab=shoppinglist')
})

test('no context means no network call and idle empty state', async () => {
  const f = fixture()
  f.setContext(null)
  await f.load()
  assert.equal(f.requests.length, 0)
  assert.equal(f.state.status, 'idle')
  assert.equal(f.state.actions.length, 0)
})

test('loads actions for active organization and rejects mismatched organization response', async () => {
  const f = fixture()
  const first = f.load()
  f.requests[0].resolve({
    organizationId: '10',
    actions: [{ id: '7', organizationId: '10', title: 'Winterlager', startDate: '2026-12-31', endDate: '2027-01-03', openListsCount: 2 }],
  })
  await first
  assert.equal(f.state.status, 'ready')
  assert.equal(f.state.actions[0].title, 'Winterlager')

  const second = f.load()
  f.requests[1].resolve({ organizationId: '20', actions: [] })
  await second
  assert.equal(f.state.status, 'error')
  assert.equal(f.state.actions.length, 0)
})

test('late response from previous organization cannot overwrite newer organization state', async () => {
  const f = fixture()
  const old = f.load()
  f.setContext({ userId: '1', organizationId: '20' })
  const next = f.load()
  assert.equal(f.requests[0].signal.aborted, true)
  f.requests[1].resolve({
    organizationId: '20',
    actions: [{ id: '9', organizationId: '20', title: 'Neu', startDate: '2027-01-01', endDate: '2027-01-02', openListsCount: 1 }],
  })
  await next
  f.requests[0].resolve({
    organizationId: '10',
    actions: [{ id: '1', organizationId: '10', title: 'Alt', startDate: '2027-01-01', endDate: '2027-01-02', openListsCount: 3 }],
  })
  await old
  assert.equal(f.state.status, 'ready')
  assert.equal(f.state.actions[0].title, 'Neu')
})

test('403 clears state and surfaces error message', async () => {
  const f = fixture()
  const p = f.load()
  f.requests[0].reject({ statusCode: 403 })
  await p
  assert.equal(f.state.status, 'error')
  assert.equal(f.state.actions.length, 0)
  assert.match(f.state.error, /Kein Zugriff/)
})
