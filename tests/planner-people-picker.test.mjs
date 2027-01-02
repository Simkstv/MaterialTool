import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const { ref } = require('vue')
const source = readFileSync(new URL('../app/composables/usePlanerPeoplePicker.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
const loaded = { exports: {} }
runInNewContext(outputText, { module: loaded, exports: loaded.exports, require })

test('Die Personensuche findet Name, Rolle und E-Mail', () => {
  const picker = loaded.exports.usePlanerPeoplePicker({
    open: ref(true),
    people: [
      { id: '1', name: 'Anna Müller', role: 'Leitung', email: 'Mueller@example.org' },
      { id: '2', name: 'Ben Koch', role: 'Mitglied' },
    ],
    isSelected: () => false,
    onToggle: () => {},
  })
  const find = (query) => {
    picker.query.value = query
    return Array.from(picker.filteredPeople.value, person => person.id)
  }
  assert.deepEqual(find('mueller@'), ['1'])
  assert.deepEqual(find('koch'), ['2'])
  assert.deepEqual(find('leitung'), ['1'])
  assert.deepEqual(find('niemand'), [])
})
