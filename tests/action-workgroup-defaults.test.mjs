import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const ts = createRequire(import.meta.url)('typescript')
const module = { exports: {} }
runInNewContext(ts.transpileModule(readFileSync(new URL('../app/lib/actionWorkgroupDefaults.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { module, exports: module.exports })
const plain = value => JSON.parse(JSON.stringify(value))
const build = (selected, own = []) => plain(module.exports.buildNewWorkgroups(selected, own))

test('selected standard workgroups keep their order and responsibility', () => {
  assert.deepEqual(build(['material', 'kitchen']), [
    { name: 'AK Küche', icon: 'utensils', responsibility: 'kitchen' },
    { name: 'AK Material', icon: 'package', responsibility: 'material' },
  ])
  assert.deepEqual(build([]), [])
})

test('own workgroups get the AK prefix once; rows without a name are ignored', () => {
  assert.deepEqual(build([], [
    { name: ' Lagerbau ', responsibility: '' }, { name: 'AK Kueche', responsibility: 'kitchen' }, { name: '  ', responsibility: 'program' },
  ]), [
    { name: 'AK Lagerbau', icon: 'users' },
    { name: 'AK Kueche', icon: 'utensils', responsibility: 'kitchen' },
  ])
})
