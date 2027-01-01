import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const ts = createRequire(import.meta.url)('typescript')
const module = { exports: {} }
runInNewContext(ts.transpileModule(readFileSync(new URL('../app/lib/materialIssues.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { module, exports: module.exports })
const { formatMaterialIssueDetails, groupMaterialIssues, handlesMaterialIssues } = module.exports

const material = (id, name, status, extra = {}) => ({ id, name, status, location: 'Keller', ...extra })
const summary = items => Array.from(groupMaterialIssues(items), group => [group.status, ...Array.from(group.materials, item => item.id)])

test('only defective and damaged material is listed, defects first, on every level', () => {
  assert.deepEqual(summary([
    material(1, 'Kiste', 'Beschädigt', { children: [
      material(2, 'Blatt 10', 'Defekt'),
      material(3, 'Blatt 2', 'Defekt', { children: [material(4, 'Abspannseil', 'Beschädigt')] }),
    ] }),
    ...['Im Lager', 'Außer Haus', 'In Reparatur', 'Überprüfen', 'Verbraucht', 'Leer']
      .map((status, index) => material(10 + index, 'Topf', status)),
  ]), [['Defekt', 3, 2], ['Beschädigt', 4, 1]])
  assert.deepEqual(summary([material(1, 'Topf', 'Im Lager')]), [])
})

test('the second line tells materials with the same name apart', () => {
  assert.equal(formatMaterialIssueDetails(material(1, 'Blatt', 'Defekt', { belongsTo: 'Kothe 1', inventoryNumber: 'DB-1' })), 'Kothe 1 · DB-1 · Keller')
  assert.equal(formatMaterialIssueDetails(material(1, 'Blatt', 'Defekt', { location: '' })), undefined)
})

test('material managers and organization admins handle material issues', () => {
  assert.equal(handlesMaterialIssues(['Materialwart']), true)
  assert.equal(handlesMaterialIssues(['Mitglied', 'OrganizationAdmin']), true)
  assert.equal(handlesMaterialIssues(['Mitglied', 'Leser']), false)
  assert.equal(handlesMaterialIssues([]), false)
})
