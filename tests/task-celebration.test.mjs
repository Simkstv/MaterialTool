import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const ts = createRequire(import.meta.url)('typescript')
const module = { exports: {} }
runInNewContext(ts.transpileModule(readFileSync(new URL('../app/lib/taskCelebration.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { module, exports: module.exports })
const { findMissedCelebration, findTaskCelebration } = module.exports

const task = (id, status) => ({ id, status, title: `Aufgabe ${id}` })
const snapshot = (tasks, successes = []) => ({ tasks, successes: successes.map(key => ({ key, title: `${key} ist startklar!` })) })
const open = [task('a', 'now'), task('b', 'later'), task('c', 'done')]

test('a newly completed task is celebrated with its progress', () => {
  const result = findTaskCelebration(snapshot(open), snapshot([task('a', 'done'), task('b', 'later'), task('c', 'done')]))
  assert.equal(result.level, 'task')
  assert.equal(result.title, 'Aufgabe a')
  assert.equal(result.detail, 'Erledigt · 2 von 3')
  assert.deepEqual([...result.taskIds], ['a'])
})

test('nothing is celebrated without a task changing to done', () => {
  assert.equal(findTaskCelebration(snapshot(open), snapshot(open)), null)
  assert.equal(findTaskCelebration(snapshot(open), snapshot([...open, task('d', 'done')])), null)
  assert.equal(findTaskCelebration(snapshot(open), snapshot([task('a', 'now'), task('b', 'later'), task('c', 'now')])), null)
  // Eine ausgeblendete Aufgabe macht den AK bereit, erledigt wurde aber nichts.
  assert.equal(findTaskCelebration(snapshot(open), snapshot(open.slice(1), ['7'])), null)
})

test('several tasks at once share one message', () => {
  const result = findTaskCelebration(snapshot(open), snapshot(open.map(entry => ({ ...entry, status: 'done' }))))
  assert.equal(result.title, '2 Aufgaben')
  assert.equal(result.taskIds.length, 2)
})

test('the biggest new success wins and known ones are not repeated', () => {
  const done = [task('a', 'done'), task('b', 'later'), task('c', 'done')]
  assert.equal(findTaskCelebration(snapshot(open), snapshot(done, ['7'])).level, 'workgroup')
  const action = findTaskCelebration(snapshot(open), snapshot(done, ['action', '7']))
  assert.equal(action.level, 'action')
  assert.equal(action.title, 'action ist startklar!')
  assert.equal(findTaskCelebration(snapshot(open, ['7']), snapshot(done, ['7'])).level, 'task')
})

const auto = (id, workgroupId, isMine, status = 'done') => ({ ...task(id, status), kind: 'auto', taskKey: id, workgroupId, isMine })
const nothingSeen = () => false

test('a missed ready action is caught up once, including its workgroups', () => {
  const state = snapshot([auto('a', '7', false), auto('return', '8', false, 'later')], ['action', '7'])
  const result = findMissedCelebration(state, nothingSeen)
  assert.equal(result.level, 'action')
  assert.deepEqual([...result.successKeys], ['action', '7'])
  assert.deepEqual([...result.taskIds], ['a'])
  assert.equal(findMissedCelebration(state, key => key === 'action'), null)
})

test('a missed workgroup is only caught up by its members', () => {
  const tasks = [auto('a', '7', true), auto('b', '8', false), auto('c', '9', true), auto('d', null, false, 'later')]
  const result = findMissedCelebration(snapshot(tasks, ['8', '7', '9']), nothingSeen)
  assert.equal(result.level, 'workgroup')
  assert.equal(result.title, '7 ist startklar!')
  assert.deepEqual([...result.successKeys], ['7', '9'])
  assert.equal(findMissedCelebration(snapshot(tasks, ['8']), nothingSeen), null)
  const assigned = { ...auto('b', '8', false), kind: 'custom', isMine: true }
  assert.equal(findMissedCelebration(snapshot([auto('a', '8', false), assigned], ['8']), nothingSeen), null)
})

test('completed tasks alone are never caught up', () => {
  assert.equal(findMissedCelebration(snapshot([auto('a', '7', true), auto('b', '7', true, 'now')]), nothingSeen), null)
})
