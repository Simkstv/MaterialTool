import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const { reactive } = require('vue')
const source = readFileSync(new URL('../app/composables/usePlanerPeopleSelection.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
const loaded = { exports: {} }
runInNewContext(outputText, {
  module: loaded,
  exports: loaded.exports,
  require: name => name === 'vue'
    ? require('vue')
    : { resolvePersonFromOptions: (label, people) => people.find(p => [p.id, p.shortName, p.name].includes(label)) },
})

const people = [
  { id: '1', name: 'Anna Müller', shortName: 'Anna M.' },
  { id: '2', name: 'Anna Müller', shortName: 'Anna M.' },
  { id: '3', name: 'Ben Koch', shortName: 'Ben K.' },
]

function setup(labels, ids) {
  const block = reactive({ labels, ids })
  const selection = loaded.exports.usePlanerPeopleSelection({
    labels: () => block.labels,
    ids: () => block.ids,
    people: () => people,
    onChange: (nextLabels, nextIds) => Object.assign(block, { labels: nextLabels, ids: nextIds }),
  })
  return { selection, state: () => JSON.parse(JSON.stringify(block)), selected: () => [...selection.selectedIds.value] }
}

test('Gleichnamige Personen werden einzeln ausgewählt und entfernt', () => {
  const { selection, state, selected } = setup(['Anna Müller'], ['2'])
  assert.deepEqual(selected(), ['2'])
  selection.togglePerson(people[0])
  assert.deepEqual(state(), { labels: ['Anna Müller', 'Anna Müller'], ids: ['2', '1'] })
  selection.removePerson('2')
  assert.deepEqual(state(), { labels: ['Anna Müller'], ids: ['1'] })
  selection.togglePerson(people[0])
  assert.deepEqual(state(), { labels: [], ids: [] })
})

test('Einträge ohne gespeicherte ID werden über den Namen zugeordnet', () => {
  const { selection, state, selected } = setup(['Ben K.', 'Unbekannt'], undefined)
  assert.deepEqual(selected(), ['3'])
  selection.togglePerson(people[1])
  assert.deepEqual(state(), { labels: ['Ben K.', 'Unbekannt', 'Anna Müller'], ids: ['3', '2'] })
  assert.deepEqual(selected(), ['3', '2'])
  selection.removeLastPerson()
  assert.deepEqual(state(), { labels: ['Ben K.', 'Unbekannt'], ids: ['3'] })
})
