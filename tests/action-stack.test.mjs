import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const ts = createRequire(import.meta.url)('typescript')
const module = { exports: {} }
runInNewContext(ts.transpileModule(readFileSync(new URL('../app/lib/actionStack.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { module, exports: module.exports })
const { enterStack, moveInStack, orderStackActions, restOffsets, stripHeight } = module.exports
const plain = value => JSON.parse(JSON.stringify(value))

const action = (id, startDate, endDate) => ({ id, startDate, endDate })

test('the next or running action comes first, past ones go to the back', () => {
  const actions = [
    action('late', '2027-05-28', '2027-05-30'),
    action('past', '2027-05-01', '2027-05-03'),
    action('running', '2027-05-10', '2027-05-20'),
    action('older', '2027-04-30', '2027-05-01'),
  ]
  assert.deepEqual(plain(orderStackActions(actions, '2027-05-20').map(item => item.id)), ['running', 'late', 'older', 'past'])
})

test('rest edges match the design for six cards', () => {
  assert.deepEqual(plain(restOffsets(6)), [0, 7, 13, 18, 22, 25])
  assert.deepEqual(plain(restOffsets(1)), [0])
})

test('up to three cards show every title, larger stacks only the open one', () => {
  assert.equal(stripHeight(2, 3, 1), 30)
  assert.equal(stripHeight(2, 6, 1), 12)
  assert.equal(stripHeight(1, 6, 1), 30)
})

for (const count of [2, 3, 4, 6, 9, 14]) {
  test(`every one of ${count} cards is reachable in order and none is skipped`, () => {
    for (const direction of [1, -1]) {
      const from = direction === 1 ? -20 : 400
      let active = enterStack(from, count, 1)
      let state = { active, open: active || 1 }
      const seen = [active]
      for (let y = from; y >= -20 && y <= 400; y += direction) {
        state = moveInStack(y, count, state)
        if (state.active !== active) {
          assert.equal(Math.abs(state.active - active), 1)
          active = state.active
          seen.push(active)
        }
      }
      const expected = [...Array(count).keys()]
      assert.deepEqual(seen, direction === 1 ? expected.reverse() : expected)
    }
  })

  test(`a resting pointer never flickers between ${count} cards`, () => {
    for (let y = -20; y < 300; y++) {
      const active = enterStack(y, count, 1)
      const first = moveInStack(y, count, { active, open: active || 1 })
      assert.deepEqual(plain(moveInStack(y, count, first)), plain(first), `y=${y}`)
    }
  })
}
