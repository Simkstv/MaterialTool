import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const ts = createRequire(import.meta.url)('typescript')
function load(path, imports = {}, globals = {}) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8')
  const module = { exports: {} }
  runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { module, exports: module.exports, AbortController, require: name => imports[name], ...globals })
  return module.exports
}
const format = load('../app/lib/format.ts')
const {
  countActionTasks, countDueNow, createActionTasksSession, formatTaskDetails, formatTaskHint, formatTaskStatusLine, getTaskLink,
  groupActionTasksByAction,
  assignTasksToWorkgroups, groupActionTasksByWorkgroup, listActionTaskSuccesses, parseActionTasksResponse,
} = load('../app/lib/actionTasks.ts', {
  '@/lib/format': format,
  '@/lib/news': load('../app/lib/news.ts', { '@/lib/format': format }),
})

const auto = (id, extra = {}) => ({
  id, kind: 'auto', taskKey: 'team', title: 'Team aufstellen', actionId: '5', actionTitle: 'Sommerlager',
  workgroupId: '7', workgroupName: 'AK Leitung', isMine: true, status: 'now', targetDate: '2027-03-14',
  progress: null, progressLabel: null, completedAt: null, link: '/actions/5?tab=teilnehmer', revision: null, canEdit: false, canDelete: false, isManual: false, ...extra,
})
const custom = (id, extra = {}) => auto(id, {
  kind: 'custom', taskKey: null, title: 'Bus anfragen', targetDate: null, link: '/actions/5', revision: 3, canEdit: true, canDelete: true, ...extra,
})
const response = (items, organizationId = '10') => ({ organizationId, items })
const ids = items => Array.from(items, entry => entry.id)
const settle = () => new Promise(resolve => setImmediate(resolve))

function fixture() {
  let context = { userId: '1', organizationId: '10' }
  const requests = [], saves = [], states = []
  const session = createActionTasksSession(() => context, {
    load: (organizationId, signal) => new Promise((resolve, reject) => requests.push({ organizationId, signal, resolve, reject })),
    setDone: (organizationId, task, done) => new Promise((resolve, reject) => saves.push({ organizationId, task, done, resolve, reject })),
  }, state => states.push(state))
  return {
    ...session, requests, saves,
    setContext(next) { context = next },
    get state() { return states.at(-1) },
    status(id) { return states.at(-1).items.find(item => item.id === id)?.status },
    async answer(items, organizationId) { requests.at(-1).resolve(response(items, organizationId)); await settle() },
  }
}

test('the response is validated and must belong to the organization', () => {
  assert.equal(parseActionTasksResponse(response([auto('a', { progress: { current: 2, total: 4 } }), custom('c')]), '10').length, 2)
  for (const value of [null, [], {}, response([], '20'), { organizationId: '10' }])
    assert.throws(() => parseActionTasksResponse(value, '10'))
  for (const extra of [{ id: '' }, { kind: 'other' }, { taskKey: null }, { isMine: 1 }, { status: 'overdue' }, { targetDate: '14.03.2027' },
    { progress: { current: -1, total: 4 } }, { progress: {} }, { completedAt: 'gestern' }, { link: null }, { link: '//example.org' }, { revision: 2 }, { isManual: undefined }])
    assert.throws(() => parseActionTasksResponse(response([auto('a', extra)]), '10'), JSON.stringify(extra))
  for (const extra of [{ taskKey: 'team' }, { revision: null }, { canEdit: undefined }, { canDelete: undefined }])
    assert.throws(() => parseActionTasksResponse(response([custom('c', extra)]), '10'), JSON.stringify(extra))
})

test('progress and the navigation count', () => {
  const tasks = [
    auto('now'), auto('other', { isMine: false }), custom('own'), auto('later', { status: 'later' }), auto('done', { status: 'done' }),
  ]
  assert.deepEqual({ ...countActionTasks(tasks) }, { done: 1, total: 5 })
  assert.equal(countDueNow(tasks), 1)
})

test('tasks are grouped by action, the nearest task and its action come first', () => {
  const at = (actionId, actionTitle, targetDate, extra = {}) => ({ actionId, actionTitle, targetDate, ...extra })
  const groups = groupActionTasksByAction([
    auto('finished', at('1', 'Altes Lager', '2026-01-01', { status: 'done' })),
    custom('undated-only', at('2', 'Ausflug', null)),
    auto('summer-late', at('3', 'Sommerlager', '2027-05-07', { status: 'later' })),
    custom('summer-undated', at('3', 'Sommerlager', null)),
    custom('summer-near', at('3', 'Sommerlager', '2027-04-01')),
    auto('summer-done-old', at('3', 'Sommerlager', '2026-01-01', { status: 'done', completedAt: '2026-12-19T17:00:00Z' })),
    auto('summer-done-new', at('3', 'Sommerlager', '2026-01-01', { status: 'done', completedAt: '2026-12-28T17:00:00Z' })),
    auto('whitsun-overdue', at('4', 'Pfingstlager', '2026-11-14')),
    auto('same-title', at('5', 'Sommerlager', '2027-06-01')),
    auto('not-mine', at('4', 'Pfingstlager', '2026-01-01', { isMine: false })),
  ], 'all')
  assert.deepEqual(ids(groups.map(group => ({ id: group.actionId }))), ['4', '3', '5', '2', '1'])
  assert.deepEqual(ids(groups[1].open), ['summer-near', 'summer-late', 'summer-undated'])
  assert.deepEqual(ids(groups[1].done), ['summer-done-new', 'summer-done-old'])
  assert.equal(groups[4].open.length, 0)
  assert.deepEqual(ids(groups[0].open), ['whitsun-overdue'])
  assert.deepEqual({ ...groups[1].counts }, { done: 2, total: 5 })
})

test('urgent shows own tasks that are due now, the counter still covers the whole action', () => {
  const tasks = [
    auto('late', { targetDate: '2027-03-14' }), auto('soon', { targetDate: '2027-02-01' }),
    auto('later', { status: 'later', targetDate: '2027-01-01' }), custom('own', { targetDate: '2026-12-01' }),
    auto('done', { status: 'done' }), auto('other', { isMine: false }),
    auto('not-urgent', { actionId: '6', status: 'later' }), auto('first', { actionId: '7', targetDate: '2027-01-15' }),
  ]
  const groups = groupActionTasksByAction(tasks, 'urgent')
  assert.deepEqual(Array.from(groups, group => group.actionId), ['7', '5'])
  assert.deepEqual(ids(groups[1].open), ['soon', 'late'])
  assert.equal(groups[1].done.length, 0)
  assert.deepEqual({ ...groups[1].counts }, { done: 1, total: 5 })
  assert.equal(countDueNow(tasks), groups.reduce((sum, group) => sum + group.open.length, 0))
})

test('the row names the due date, the hint progress or completion', () => {
  assert.equal(formatTaskDetails(auto('a'), 'all'), 'Jetzt dran · bis 14. März')
  assert.equal(formatTaskDetails(auto('a'), 'urgent'), 'bis 14. März')
  assert.equal(formatTaskDetails(auto('a', { status: 'later' }), 'all'), 'bis 14. März')
  assert.equal(formatTaskDetails(custom('a'), 'all'), undefined)
  assert.equal(formatTaskDetails(auto('a', { status: 'done' }), 'all'), undefined)
  assert.equal(formatTaskHint(auto('a', { progressLabel: '2 von 4 AKs' })), '2 von 4 AKs')
  assert.equal(formatTaskHint(auto('a', { status: 'later' })), undefined)
  assert.equal(formatTaskHint(auto('a', { status: 'done', completedAt: '2026-12-27T23:30:00Z' })), '28. Dez.')
  assert.equal(formatTaskHint(auto('a', { status: 'done', progressLabel: '4 von 4 AKs' })), undefined)
})

test('links of open automatic tasks name the task, so the action opens the exact place', () => {
  assert.equal(getTaskLink(auto('a', { taskKey: 'recipes', link: '/actions/5?tab=calendar' })), '/actions/5?tab=calendar&task=recipes')
  assert.equal(getTaskLink(auto('a', { taskKey: 'location', link: '/actions/5' })), '/actions/5?task=location')
  assert.equal(getTaskLink(auto('a', { status: 'done', link: '/actions/5?tab=calendar' })), '/actions/5?tab=calendar')
  assert.equal(getTaskLink(custom('c')), '/actions/5')
})

test('several views opening together cause one request', async () => {
  const f = fixture()
  void f.refresh()
  void f.refresh()
  assert.equal(f.requests.length, 1)
  await f.answer([auto('a')])
  assert.equal(f.state.status, 'ready')
  void f.refresh()
  assert.equal(f.requests.length, 2)
  assert.equal(f.state.status, 'ready')
})

test('a custom task is checked at once and keeps the new revision', async () => {
  const f = fixture()
  void f.load()
  await f.answer([custom('c'), auto('a')])
  const saved = f.setDone('c', true)
  void f.setDone('c', false)
  assert.equal(f.status('c'), 'done')
  assert.equal(f.saves.length, 1)
  assert.equal(f.saves[0].task.revision, 3)

  // Ein älterer Stand vom Server nimmt das Häkchen nicht zurück
  void f.load()
  await f.answer([custom('c')])
  assert.equal(f.status('c'), 'done')

  f.saves[0].resolve(4)
  await saved
  assert.equal(f.state.items[0].revision, 4)
  assert.equal(f.requests.length, 3)
  await f.answer([custom('c', { status: 'done', revision: 4 })])
  assert.equal(f.status('c'), 'done')
})

test('a failed save restores the task, reloads and reports the error', async () => {
  const f = fixture()
  void f.load()
  await f.answer([custom('c')])
  const saved = f.setDone('c', true)
  f.saves[0].reject({ statusCode: 409 })
  await assert.rejects(saved, { statusCode: 409 })
  assert.equal(f.status('c'), 'now')
  assert.equal(f.requests.length, 2)
})

test('automatic and locked tasks cannot be checked', async () => {
  const f = fixture()
  void f.load()
  await f.answer([auto('a', { canEdit: true }), custom('c', { canEdit: false })])
  await f.setDone('a', true)
  await f.setDone('c', true)
  await f.setDone('missing', true)
  assert.equal(f.saves.length, 0)
})

test('late answers of the previous organization are discarded', async () => {
  const f = fixture()
  void f.load()
  await f.answer([custom('c')])
  const saved = f.setDone('c', true)
  void f.load()
  const old = f.requests.at(-1)
  f.setContext({ userId: '1', organizationId: '20' })
  f.invalidate()
  assert.equal(old.signal.aborted, true)
  assert.equal(f.state.items.length, 0)
  void f.load()
  old.resolve(response([custom('old')]))
  f.saves[0].reject(new Error('offline'))
  await saved
  assert.equal(f.state.status, 'loading')
  await f.answer([custom('new')], '20')
  assert.deepEqual(ids(f.state.items), ['new'])
  assert.equal(f.requests.length, 3)
})

test('errors are shown on the first load, a failed refresh keeps the list', async () => {
  const f = fixture()
  void f.load()
  f.requests[0].reject({ statusCode: 403 })
  await settle()
  assert.equal(f.state.status, 'error')
  assert.match(f.state.error, /keinen Zugriff/)
  void f.refresh()
  await f.answer([auto('a')])
  void f.load()
  f.requests.at(-1).reject(new Error('offline'))
  await settle()
  assert.equal(f.state.status, 'ready')
  assert.deepEqual(ids(f.state.items), ['a'])
})

test('saving keeps due date and assignee and uses the revision of the list', async () => {
  const calls = []
  const { actionTasksApi } = load('../app/services/actionTasksApi.ts', {
    '@/lib/actionPlannerModel': { assertUnsignedBigIntId: value => value },
    '@/lib/actionsApiModel': { mapActionDetail: value => value },
    '@/services/actionApi': {
      actionApi: {
        getById: async () => ({ tasks: [{ id: '9', title: 'Bus anfragen', isDone: false, dueDate: '2027-02-01', assignedUserId: '4', position: 2, revision: 5 }] }),
        updateTask: async (...args) => { calls.push(args); return { revision: 4 } },
      },
    },
  })
  assert.equal(await actionTasksApi.setDone('10', custom('custom:9'), true), 4)
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [['10', '5', '9', {
    title: 'Bus anfragen', isDone: true, dueDate: '2027-02-01', assignedUserId: '4', position: 2, revision: 3,
  }]])
  await assert.rejects(actionTasksApi.setDone('10', custom('custom:8'), true))
})

test('inside an action open tasks are grouped by workgroup, own tasks without one come last', () => {
  const tasks = [
    auto('schedule', { workgroupId: '8', workgroupName: 'AK Programm' }), custom('own', { workgroupId: '8', workgroupName: 'AK Programm' }),
    custom('loose', { workgroupId: null, workgroupName: null }), auto('recipes', { workgroupId: '9', workgroupName: 'AK Küche', status: 'later' }),
    auto('material', { workgroupId: '8', workgroupName: 'AK Programm', status: 'later' }), auto('done', { status: 'done' }),
  ]
  const { open, done } = groupActionTasksByWorkgroup(tasks)
  assert.deepEqual(Array.from(open, section => [section.title, ...ids(section.tasks)]), [
    ['AK Programm', 'schedule', 'own', 'material'], ['AK Küche', 'recipes'], ['Eigene Aufgaben', 'loose'],
  ])
  assert.deepEqual(ids(done), ['done'])
})

test('every task in the overview belongs to a workgroup, otherwise to the lead', () => {
  const groups = [{ id: '7', kind: 'lead' }, { id: '9', kind: 'custom' }]
  const assigned = assignTasksToWorkgroups([
    auto('a', { workgroupId: '9' }), custom('b', { workgroupId: null }), custom('c', { workgroupId: '404' }), auto('d'),
  ], groups)
  assert.deepEqual(ids(assigned.get('7')), ['b', 'c', 'd'])
  assert.deepEqual(ids(assigned.get('9')), ['a'])
})

test('the status line names progress, date or completion', () => {
  const line = extra => formatTaskStatusLine(auto('a', extra))
  assert.equal(line({ taskKey: 'schedule', progress: { current: 3, total: 14 } }), 'Jetzt dran · 3 von 14 Tagen')
  assert.equal(line({ taskKey: 'recipes', progress: { current: 0, total: 1 } }), 'Jetzt dran · 0 von 1 Mahlzeit')
  assert.equal(line({ progress: { current: 2, total: 4 }, progressLabel: '2 von 4 AKs' }), 'Jetzt dran · 2 von 4 AKs')
  assert.equal(line({ taskKey: 'location' }), 'Jetzt dran')
  assert.equal(line({ taskKey: 'recipes', progressLabel: 'Tagesplan noch offen' }), 'Jetzt dran · Tagesplan noch offen')
  assert.equal(line({ status: 'later', targetDate: '2027-05-07', progress: { current: 1, total: 2 } }), 'bis 7. Mai')
  assert.equal(line({ status: 'done' }), 'Erledigt')
  assert.equal(line({ status: 'done', completedAt: '2026-12-28T17:00:00Z' }), 'Erledigt am 28. Dezember')
  assert.equal(line({ status: 'done', isManual: true, completedAt: '2026-12-28T17:00:00Z' }), 'Von Hand erledigt am 28. Dezember')
  assert.equal(line({ isManual: true }), 'Jetzt dran · von Hand geöffnet')
  assert.equal(line({ status: 'later', targetDate: '2027-05-07', isManual: true }), 'bis 7. Mai · von Hand geöffnet')
  assert.equal(formatTaskStatusLine(custom('c')), undefined)
  assert.equal(formatTaskStatusLine(custom('c', { targetDate: '2027-04-05' })), 'bis 5. April')
})

test('a workgroup or the whole action is ready once nothing before the action is open', () => {
  const kitchen = extra => auto('k', { taskKey: 'recipes', workgroupId: '9', workgroupName: 'AK Küche', status: 'done', ...extra })
  const giveBack = auto('r', { taskKey: 'return', workgroupId: '10', workgroupName: 'AK Material', status: 'later' })
  const titles = tasks => Array.from(listActionTaskSuccesses(tasks, 'Sommerlager 2027'), entry => entry.title)
  assert.deepEqual(titles([auto('t'), kitchen(), giveBack]), ['AK Küche ist startklar!'])
  assert.deepEqual(titles([auto('t'), kitchen(), custom('c', { workgroupId: '9', workgroupName: 'AK Küche' })]), [])
  assert.deepEqual(titles([kitchen(), giveBack]), ['Sommerlager ist startklar!', 'AK Küche ist startklar!'])
  assert.deepEqual(titles([kitchen(), custom('c')]), ['AK Küche ist startklar!'])
  assert.deepEqual(titles([]), [])
  assert.deepEqual(titles([giveBack, custom('c', { status: 'done' })]), [])
})
