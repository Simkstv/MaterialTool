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
const build = selected => plain(module.exports.buildNewWorkgroups(selected))

test('selected workgroups keep the preset order and their responsibility', () => {
  assert.deepEqual(build(['Material', 'Küche']), [
    { name: 'AK Küche', icon: 'utensils', responsibility: 'kitchen' },
    { name: 'AK Material', icon: 'package', responsibility: 'material' },
  ])
  assert.deepEqual(build([]), [])
})

test('presets without a responsibility leave the field out', () => {
  assert.deepEqual(build(['Lagerbau']), [{ name: 'AK Lagerbau', icon: 'tent' }])
})

test('kitchen, program and material are preselected', () => {
  assert.deepEqual(plain(module.exports.preselectedWorkgroups()), ['Küche', 'Programm', 'Material'])
})

test('the backend accepts every preset icon', () => {
  const source = readFileSync(new URL('../backend/DTOs/Action/ActionDtos.cs', import.meta.url), 'utf8')
  const allowed = source.match(/AllowedWorkgroupIcons[^{]*\{([^}]*)\}/)[1]
  for (const { icon } of module.exports.READY_WORKGROUPS) assert.ok(allowed.includes(`"${icon}"`), icon)
})

const { listReadyWorkgroups, matchReadyWorkgroup } = module.exports

test('ready workgroups leave out existing names and taken responsibilities', () => {
  const labels = existing => Array.from(listReadyWorkgroups(existing), group => group.label)
  assert.deepEqual(labels([]).slice(0, 4), ['Küche', 'Programm', 'Material', 'Lagerbau'])
  const left = labels([{ name: 'AK Kochen', responsibility: 'kitchen' }, { name: 'Technik' }])
  assert.equal(left.includes('Küche'), false)
  assert.equal(left.includes('Technik'), false)
  assert.equal(left.includes('Programm'), true)
})

test('own names suggest icon and responsibility', () => {
  assert.equal(matchReadyWorkgroup('Kochen').responsibility, 'kitchen')
  assert.equal(matchReadyWorkgroup('Lagerbauten').icon, 'tent')
  assert.equal(matchReadyWorkgroup('Lagerbauten').responsibility, null)
  assert.equal(matchReadyWorkgroup('Nachtwache'), null)
})
