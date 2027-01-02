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

const { aggregateShoppingList, resolveRecipePortions, summarizeShoppingList } = load('../app/lib/shoppingList.ts', {
  '@/lib/ingredientCategories': { ingredientCategories: [] },
})

const recipe = {
  portions: 4,
  ingredients: [
    { name: 'Gurke', amount: '2 Stk.', category: 'Obst' },
    { name: 'Zwiebeln', amount: '300 g', category: 'Obst' },
  ],
}

function labels(portions) {
  return aggregateShoppingList([{ recipe, portions }])
    .flatMap(group => group.items)
    .map(item => item.amountLabel)
}

test('ohne Personenzahl gelten die Portionen aus dem Rezept', () => {
  assert.equal(resolveRecipePortions(undefined, 0, 4), 4)
  assert.equal(resolveRecipePortions(undefined, undefined, 4), 4)
  assert.equal(resolveRecipePortions(0, 0, 0), 1)
  assert.deepEqual([...labels(resolveRecipePortions(undefined, 0, 4))], ['2 Stk.', '300 g'])
})

test('eigene Portionen gehen vor Personenzahl, Personenzahl vor Rezept', () => {
  assert.equal(resolveRecipePortions(20, 32, 4), 20)
  assert.equal(resolveRecipePortions(undefined, 32, 4), 32)
  assert.deepEqual([...labels(32)], ['16 Stk.', '2,4 kg'])
})

test('Mengen zeigen nie „-0“', () => {
  assert.deepEqual([...labels(0)], ['0 Stk.', '0 g'])
})

test('Zusammenfassung kommt ohne Personenzahl zurecht', () => {
  const summary = summarizeShoppingList(
    { recipePortionOverrides: {}, customItems: [], checkedIngredientKeys: ['gurke'] },
    [{ key: 'a', recipe, day: { dayNumber: 2, shortLabel: 'Sa', date: '2. Jan' } }],
    { defaultPortions: 0 },
  )
  assert.equal(summary.totalIngredients, 2)
  assert.equal(summary.checkedCount, 1)
})
