import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')

function load(path, imports = {}) {
  const module = { exports: {} }
  const { outputText, diagnostics } = ts.transpileModule(
    readFileSync(new URL(path, import.meta.url), 'utf8'),
    {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true },
      reportDiagnostics: true,
    },
  )
  assert.equal(diagnostics.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0)
  runInNewContext(outputText, {
    module,
    exports: module.exports,
    AbortController,
    require: (name) => {
      assert.ok(name in imports, `Unexpected import: ${name}`)
      return imports[name]
    },
  })
  return module.exports
}

const actionsData = load('../app/lib/actionsData.ts', { '@/lib/format': load('../app/lib/format.ts') })
const shoppingList = load('../app/lib/shoppingList.ts', {
  '@/lib/ingredientCategories': load('../app/lib/ingredientCategories.ts', {
    // Icons spielen hier keine Rolle
    '@lucide/vue': {},
  }),
})
const {
  buildOpenShoppingGroups,
  buildShoppingListUrl,
  createShoppingQuickAccessSession,
  isWithinShoppingWindow,
} = load('../app/lib/shoppingQuickAccess.ts', {
  '@/lib/actionsData': actionsData,
  '@/lib/shoppingList': shoppingList,
})

// Werte aus dem vm-Kontext haben andere Prototypen
const plain = value => JSON.parse(JSON.stringify(value))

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

test('shopping window runs from two days before the start to the last day', () => {
  const inWindow = today => isWithinShoppingWindow('2027-05-14', '2027-05-16', today)
  assert.equal(inWindow('2027-05-11'), false)
  assert.equal(inWindow('2027-05-12'), true)
  assert.equal(inWindow('2027-05-16'), true)
  assert.equal(inWindow('2027-05-17'), false)
  assert.equal(isWithinShoppingWindow('2027-01-01', '2027-01-03', '2026-12-30'), true)
})

test('buildShoppingListUrl points to the list and encodes both IDs', () => {
  assert.equal(buildShoppingListUrl('42', '7'), '/actions/42?tab=shoppinglist&list=7')
  assert.equal(buildShoppingListUrl('a/b', 'c&d'), '/actions/a%2Fb?tab=shoppinglist&list=c%26d')
})

const entry = (key, date, names) => ({
  key,
  date,
  recipe: {
    id: key,
    name: key,
    portions: 4,
    ingredients: names.map(name => ({ name, amount: '100 g', category: 'Sonstiges', type: '' })),
  },
})
const list = (id, recipeEntryKeys, items = []) => ({
  id,
  recipeEntryKeys,
  recipePortionOverrides: {},
  hiddenIngredientKeys: [],
  items,
})
const customItem = (key, isChecked) => ({ itemKey: `custom:${key}`, name: key, amount: '1', category: 'Sonstiges', isCustom: true, isChecked })
const openAction = (lists, extra = {}) => ({
  id: '7',
  organizationId: '10',
  title: 'Maifahrt',
  startDate: '2027-05-14',
  endDate: '2027-05-16',
  recipeEntries: [
    entry('1-1', '2027-05-14', ['Nudeln', 'Tomaten']),
    entry('2-2', '2027-05-15', ['Reis']),
    entry('3-3', '2027-05-16', ['Brot']),
  ],
  lists,
  ...extra,
})

test('open lists carry days, progress and link, sorted by date', () => {
  const groups = plain(buildOpenShoppingGroups([
    openAction([list('b', ['3-3']), list('a', ['1-1', '2-2'], [customItem('Eis', true)])]),
  ], '2027-05-12'))
  assert.equal(groups.length, 1)
  assert.equal(groups[0].title, 'Maifahrt')
  assert.equal(groups[0].dateLabel, '14.–16. Mai')
  assert.deepEqual(groups[0].lists, [
    { id: 'a', label: 'Fr–Sa · 14.–15. Mai', progressLabel: '1 von 4', url: '/actions/7?tab=shoppinglist&list=a' },
    { id: 'b', label: 'So · 16. Mai', progressLabel: '0 von 1', url: '/actions/7?tab=shoppinglist&list=b' },
  ])
})

test('empty and completed lists and actions outside the window are not offered', () => {
  const actions = [
    openAction([list('leer', []), list('fertig', [], [customItem('Eis', true)])]),
    openAction([list('offen', ['1-1'])], { id: '8', startDate: '2027-06-14', endDate: '2027-06-16' }),
  ]
  assert.deepEqual(plain(buildOpenShoppingGroups(actions, '2027-05-14')), [])
})

const quickAccess = (title, organizationId = '10') => ({
  organizationId,
  actions: [openAction([], { title, organizationId })],
})

test('silent refresh publishes new data without a loading state', async () => {
  const f = fixture()
  const first = f.load()
  f.requests[0].resolve(quickAccess('Alt'))
  await first
  const before = f.states.length
  const refresh = f.load({ silent: true })
  assert.equal(f.states.length, before)
  f.requests[1].resolve(quickAccess('Neu'))
  await refresh
  assert.equal(f.state.status, 'ready')
  assert.equal(f.state.actions[0].title, 'Neu')
})

test('silent failures keep the previous state', async () => {
  const f = fixture()
  const first = f.load()
  f.requests[0].resolve(quickAccess('Alt'))
  await first
  const before = f.states.length

  const failed = f.load({ silent: true })
  f.requests[1].reject({ statusCode: 500 })
  await failed
  const mismatched = f.load({ silent: true })
  f.requests[2].resolve(quickAccess('Fremd', '20'))
  await mismatched

  assert.equal(f.states.length, before)
  assert.equal(f.state.actions[0].title, 'Alt')
})

test('silent load without data behaves like a normal load', async () => {
  const f = fixture()
  const p = f.load({ silent: true })
  assert.equal(f.state.status, 'loading')
  f.requests[0].reject({ statusCode: 500 })
  await p
  assert.equal(f.state.status, 'error')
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
    actions: [{ id: '7', organizationId: '10', title: 'Winterlager', startDate: '2026-12-31', endDate: '2027-01-03', lists: [], recipeEntries: [] }],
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
    actions: [{ id: '9', organizationId: '20', title: 'Neu', startDate: '2027-01-01', endDate: '2027-01-02', lists: [], recipeEntries: [] }],
  })
  await next
  f.requests[0].resolve({
    organizationId: '10',
    actions: [{ id: '1', organizationId: '10', title: 'Alt', startDate: '2027-01-01', endDate: '2027-01-02', lists: [], recipeEntries: [] }],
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
