import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'
const require = createRequire(import.meta.url)
const ts = require('typescript')
function load(path, imports = {}) {
  const { outputText, diagnostics } = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true },
    reportDiagnostics: true,
  })
  assert.equal(diagnostics.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0)
  const module = { exports: {} }
  runInNewContext(outputText, { module, exports: module.exports, require: name => {
    if (!(name in imports)) throw new Error(name)
    return imports[name]
  } })
  return module.exports
}
const write = load('../app/lib/materialWrite.ts')
const { validMaterialPreset, materialPresetRecordCount } = load('../app/lib/materialPreset.ts', { '@/lib/materialWrite': write })
const valid = { name: 'Kothe', category: 'zelt', location: 'Regal 2', count: 2, createGroups: true,
  items: [{name:'Kothenblatt',amount:4}, {name:'Heringe',amount:12,isPool:true}] }
test('container sets and separate pool count', () => {
  assert.equal(validMaterialPreset(valid), true)
  assert.equal(materialPresetRecordCount(valid), 5)
  assert.equal(materialPresetRecordCount({...valid,createGroups:false}), 3)
})
test('single sets and individually created records are valid', () => {
  assert.equal(validMaterialPreset({...valid,count:1,createGroups:false}), true)
})
test('reject invalid count or blank location', () => {
  for (const count of [0,1.5,21,NaN]) assert.equal(validMaterialPreset({...valid,count}),false)
  assert.equal(validMaterialPreset({...valid,location:' '}),false)
})
test('reject invalid quantities and overflowing pooled quantities', () => {
  for (const amount of [0,-1,1.5,4294967296]) assert.equal(validMaterialPreset({...valid,items:[{name:'Blatt',amount}]}),false)
  assert.equal(validMaterialPreset({...valid,items:[valid.items[0],{name:'Heringe',amount:4294967295,isPool:true}]}),false)
})
test('reject empty containers and empty templates', () => {
  assert.equal(validMaterialPreset({...valid,items:[]}),false)
  assert.equal(validMaterialPreset({...valid,items:[valid.items[1]]}),false)
  assert.equal(validMaterialPreset({...valid,createGroups:false,items:[valid.items[1]]}),true)
})
test('enforce maximum record count and item count', () => {
  const items = Array.from({length:13},(_,i)=>({name:`Teil ${i}`,amount:1}))
  assert.equal(validMaterialPreset({...valid,count:20,items}),false)
  assert.equal(validMaterialPreset({...valid,count:1,items:Array.from({length:51},()=>items[0])}),false)
})
test('validate catalog fields and reserve room for numbered container names', () => {
  assert.equal(validMaterialPreset({...valid,name:'x'.repeat(136)}),false)
  assert.equal(validMaterialPreset({...valid,category:'unknown'}),false)
  assert.equal(validMaterialPreset({...valid,items:[{name:'',amount:1}]}),false)
})
