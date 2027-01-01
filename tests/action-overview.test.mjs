import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const ts = createRequire(import.meta.url)('typescript')

function load(path, imports = {}) {
  const module = { exports: {} }
  const { outputText, diagnostics } = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true },
    reportDiagnostics: true,
  })
  assert.equal(diagnostics.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0)
  runInNewContext(outputText, {
    module,
    exports: module.exports,
    require: (name) => {
      assert.ok(name in imports, `Unexpected import: ${name}`)
      return imports[name]
    },
  })
  return module.exports
}

const {
  ACTION_SCOPES,
  countActionFilterOptions,
  formatCompactDateRange,
  formatWeekdayShort,
  getFlatMonthIndexes,
  getMonthSeason,
  matchesActionFilters,
} = load('../app/lib/actionsData.ts', { '@/lib/format': load('../app/lib/format.ts') })
const { summarizeShoppingList } = load('../app/lib/shoppingList.ts', {
  '@/lib/ingredientCategories': load('../app/lib/ingredientCategories.ts', {
    // Icons spielen hier keine Rolle
    '@lucide/vue': {},
  }),
})

const NOW = new Date('2027-01-01T12:00:00Z')
const [SCOPE_A, SCOPE_B] = ACTION_SCOPES
const action = (scope, isAssigned, hasContent) => ({
  scope,
  isAssigned,
  hasContent,
  startDate: '2027-05-14',
  endDate: '2027-05-16',
})
const ACTIONS = [
  action(SCOPE_A, true, true),
  action(SCOPE_A, true, false),
  action(SCOPE_A, false, true),
  action(SCOPE_B, false, true),
]
const filters = (extra = {}) => ({ mine: false, planning: false, scopes: [], ...extra })
const matchCount = active => ACTIONS.filter(item => matchesActionFilters(item, active, NOW)).length

test('„Meine Aktionen“ und „In Planung“ sind UND-verknüpft, Stufen untereinander ODER', () => {
  assert.equal(matchCount(filters()), 4)
  assert.equal(matchCount(filters({ mine: true })), 2)
  assert.equal(matchCount(filters({ planning: true })), 3)
  assert.equal(matchCount(filters({ mine: true, planning: true })), 1)
  assert.equal(matchCount(filters({ scopes: [SCOPE_A, SCOPE_B] })), 4)
  assert.equal(matchCount(filters({ scopes: [SCOPE_B], mine: true })), 0)
})

test('Trefferzahlen wenden nur die jeweils anderen Kriterien an', () => {
  const open = countActionFilterOptions(ACTIONS, filters(), NOW)
  assert.equal(open.mine, 2)
  assert.equal(open.planning, 3)
  assert.equal(open.scopes[SCOPE_A], 3)
  assert.equal(open.scopes[SCOPE_B], 1)

  const mine = countActionFilterOptions(ACTIONS, filters({ mine: true }), NOW)
  assert.equal(mine.mine, 2)
  assert.equal(mine.planning, 1)
  assert.equal(mine.scopes[SCOPE_A], 2)
  assert.equal(mine.scopes[SCOPE_B], 0)

  const scoped = countActionFilterOptions(ACTIONS, filters({ scopes: [SCOPE_B] }), NOW)
  assert.equal(scoped.mine, 0)
  assert.equal(scoped.scopes[SCOPE_A], 3)
  assert.equal(scoped.scopes[SCOPE_B], 1)
})

test('nur vollständig leere Reihen werden flach', () => {
  assert.deepEqual([...getFlatMonthIndexes([0, 0, 1, 0, 0, 2, 0, 0, 1, 1, 0, 0])], [0, 1, 6, 7, 10, 11])
  assert.deepEqual([...getFlatMonthIndexes(Array(12).fill(1))], [])
})

test('Jahreszeit je Monat', () => {
  assert.deepEqual(Array.from({ length: 12 }, (_, month) => getMonthSeason(month)), [
    'winter', 'winter', 'spring', 'spring', 'spring', 'summer',
    'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter',
  ])
})

test('kompakter Zeitraum und Wochentag', () => {
  assert.equal(formatCompactDateRange({ startDate: '2027-05-14', endDate: '2027-05-14' }), '14. Mai')
  assert.equal(formatCompactDateRange({ startDate: '2027-05-14', endDate: '2027-05-16' }), '14.–16. Mai')
  const acrossMonths = formatCompactDateRange({ startDate: '2027-08-30', endDate: '2027-09-02' })
  assert.match(acrossMonths, /^30\. Aug\..*2\. Sept\.$/)
  assert.equal(formatWeekdayShort('2027-05-14'), 'Fr')
})

test('Zusammenfassung zählt zusammengefasste Zutaten, Eigenes und nur gültige Haken', () => {
  const recipe = { portions: 4, ingredients: [
    { name: 'Nudeln', amount: '100 g', category: 'Sonstiges' },
    { name: 'Reis', amount: '200 g', category: 'Sonstiges' },
  ] }
  const day = (dayNumber, shortLabel, date) => ({ dayNumber, shortLabel, date })
  const summary = summarizeShoppingList({
    recipePortionOverrides: {},
    hiddenIngredientKeys: [],
    customItems: [{ id: 'eis', name: 'Eis', amount: '1', category: 'Sonstiges' }],
    checkedIngredientKeys: ['custom:eis', 'gibt-es-nicht'],
  }, [
    { key: '1-1', recipe, day: day(1, 'Fr', '2027-05-14') },
    { key: '2-1', recipe, day: day(2, 'Sa', '2027-05-15') },
  ])
  assert.equal(summary.title, 'Fr–Sa')
  assert.equal(summary.totalIngredients, 3)
  assert.equal(summary.checkedCount, 1)
})
