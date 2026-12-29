import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')
function load(path) {
  const { outputText, diagnostics } = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true },
    reportDiagnostics: true,
  })
  assert.equal(diagnostics.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0)
  const module = { exports: {} }
  runInNewContext(outputText, { module, exports: module.exports })
  return module.exports
}
const { getContainerOptions, findInventoryMaterial } = load('../app/lib/materialHierarchy.ts')
const { validMaterialWrite } = load('../app/lib/materialWrite.ts')
const { mapMaterialInventory } = load('../app/lib/materialRead.ts')
const tree = [
  { id: 1, name: 'Kiste', isContainer: true, inventoryNumber: 'VP-10-1', children: [
    { id: 2, name: 'Tasche', isContainer: true, inventoryNumber: 'VP-10-2', children: [{ id: 3, name: 'Hammer' }] },
  ] },
  { id: 4, name: 'Kiste', isContainer: true, inventoryNumber: 'VP-10-4' },
  { id: 5, name: 'Topf' },
]
const valid = { name: 'Kiste', category: 'tools', location: 'Keller', quantity: 1, status: 'Im Lager' }
function dto(id, extra = {}) {
  return { id, revision: 1, organizationId: 10, parentId: null, name: `Material ${id}`, quantity: 1,
    category: 'tools', location: 'Keller', status: 'Im Lager', isContainer: false,
    inventoryNumber: `VP-10-${id}`, children: [], ...extra }
}

test('parent picker lists containers only and uses unique labels', () => {
  const options = getContainerOptions(tree)
  assert.equal(options.map(option => option.id).join(','), '1,2,4')
  assert.equal(options[1].label, 'Kiste / Tasche · VP-10-2')
  assert.notEqual(options[0].label, options[2].label)
})
test('exclude the material and all its descendants from possible parents', () => {
  assert.equal(getContainerOptions(tree, 1).map(option => option.id).join(','), '4')
  assert.equal(getContainerOptions(tree, 2).map(option => option.id).join(','), '1,4')
})
test('a nested edit resolves the original complete item', () => {
  assert.equal(findInventoryMaterial(tree, 2), tree[0].children[0])
  assert.equal(findInventoryMaterial(tree, 2).children.length, 1)
  assert.equal(findInventoryMaterial(tree, 999), undefined)
})
test('supports explicit root, parent assignment and legacy writes', () => {
  assert.equal(validMaterialWrite(valid), true)
  assert.equal(validMaterialWrite({ ...valid, isContainer: true, parentId: null }), true)
  assert.equal(validMaterialWrite({ ...valid, isContainer: false, parentId: 1 }), true)
})
test('reject invalid or incomplete hierarchy writes', () => {
  for (const parentId of [0, -1, 0.1, 4294967296, '1']) {
    assert.equal(validMaterialWrite({ ...valid, isContainer: true, parentId }), false)
  }
  assert.equal(validMaterialWrite({ ...valid, parentId: 1 }), false)
  assert.equal(validMaterialWrite({ ...valid, isContainer: 'true' }), false)
})
test('maps saved inventory number, parent ID and parent name', () => {
  const items = mapMaterialInventory([dto(1, { isContainer: true, children: [dto(2, { parentId: 1 })] })], '10')
  assert.equal(items[0].parentId, null)
  assert.equal(items[0].inventoryNumber, 'VP-10-1')
  assert.equal(items[0].children[0].parentId, 1)
  assert.equal(items[0].children[0].belongsTo, 'Material 1')
  assert.equal(items[0].children[0].inventoryNumber, 'VP-10-2')
})
test('rejects inconsistent parent assignments rather than silently moving a material', () => {
  assert.throws(() => mapMaterialInventory([dto(2, { parentId: 1 })], '10'))
  assert.throws(() => mapMaterialInventory([dto(1, { isContainer: true, children: [dto(2, { parentId: 3 })] })], '10'))
})
