import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const ts = createRequire(import.meta.url)('typescript')
function load(path, imports = {}) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8')
  const module = { exports: {} }
  runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { module, exports: module.exports, AbortController, require: name => imports[name] })
  return module.exports
}
const { createNewsSession, formatNewsTime, groupNews, parseNewsResponse } = load('../app/lib/news.ts', {
  '@/lib/format': load('../app/lib/format.ts'),
})

const item = (id, isNew = false, extra = {}) => ({
  id, sourceIds: [id], kind: 'recipe', scope: 'organization', actionId: null, actionTitle: null, actor: 'Anna', text: 'hat ein Rezept angelegt', subject: 'Dal',
  createdAt: '2027-01-01T10:00:00Z', link: '/cookbook', isNew, ...extra,
})
const response = (items, organizationId = '10', loadedAt) => ({ organizationId, lastSeenAt: null, loadedAt, items })
const ids = items => Array.from(items, entry => entry.id)
const fresh = state => ids(state.items.filter(entry => entry.isNew))
const earlier = state => ids(state.items.filter(entry => !entry.isNew))
const settle = () => new Promise(resolve => setImmediate(resolve))

function fixture(seen = { value: [] }, dismissed = { value: [] }) {
  let context = { userId: '1', organizationId: '10' }
  const requests = [], marks = [], seenUntil = [], changes = [], states = []
  const session = createNewsSession(() => context, {
    load: (organizationId, signal) => new Promise((resolve, reject) => requests.push({ organizationId, signal, resolve, reject })),
    markSeen: async (organizationId, until) => { marks.push(organizationId); seenUntil.push(until) },
    dismiss: (organizationId, sourceIds) => new Promise((resolve, reject) => changes.push({ type: 'dismiss', organizationId, sourceIds, resolve, reject })),
    restore: (organizationId, sourceIds) => new Promise((resolve, reject) => changes.push({ type: 'restore', organizationId, sourceIds, resolve, reject })),
  }, seen, dismissed, state => states.push(state))
  return {
    ...session, requests, marks, seenUntil, changes, seen, dismissed,
    setContext(next) { context = next },
    get state() { return states.at(-1) },
    async answer(items, organizationId, loadedAt) { requests.at(-1).resolve(response(items, organizationId, loadedAt)); await settle() },
  }
}

test('the response is validated and must belong to the organization', () => {
  assert.equal(parseNewsResponse(response([item('a')]), '10').length, 1)
  assert.equal(parseNewsResponse(response([item('a', false, { link: null })]), '10')[0].link, null)
  for (const value of [null, [], {}, response([], '20'), { organizationId: '10' }])
    assert.throws(() => parseNewsResponse(value, '10'))
  for (const extra of [{ id: '' }, { kind: 7 }, { kind: 'neu', id: '' }, { actor: null }, { sourceIds: null }, { sourceIds: [1] }, { scope: 'team' }, { scope: 'action' }, { createdAt: 'gestern' }, { isNew: 1 },
    { link: undefined }, { link: '//example.org' }, { link: '/\\example.org' }, { link: 'https://example.org' }, { link: 'javascript:x()' }])
    assert.throws(() => parseNewsResponse(response([item('a', false, extra)]), '10'), JSON.stringify(extra))
})

test('accesses by tool admins are news with their own icon', () => {
  const access = item('access:7', true, {
    kind: 'access', scope: 'personal', sourceIds: [], actor: 'Tina Tool', text: 'hat Zugriff auf eure Organisation gestartet',
    subject: 'Rückfrage zum <b>Lager</b>', link: '/admin?tab=zugriffe',
  })
  const [parsed] = parseNewsResponse(response([access]), '10')
  assert.deepEqual({ ...parsed }, access)
  const list = readFileSync(new URL('../app/components/inbox/NewsList.vue', import.meta.url), 'utf8')
  assert.match(list, /access: ShieldAlert,/)
  // Der Grund ist Text einer anderen Person und nie HTML.
  assert.doesNotMatch(list, /v-html/)
})

test('unknown kinds are skipped, the other entries stay', () => {
  assert.deepEqual(ids(parseNewsResponse(response([item('a'), item('b', true, { kind: 'neu' }), item('c')]), '10')), ['a', 'c'])
})

test('the refresh on opening keeps all unseen accesses and the hint on screen', async () => {
  const f = fixture()
  const access = (id, isNew) => item(id, isNew, { kind: 'access', scope: 'personal', sourceIds: [] })
  void f.load()
  await f.answer([access('access:more', true), access('access:9', true), access('access:8', true), item('a')])
  f.open()
  // Der Server kennt alles als gelesen: Hinweis und ältere Zugriffe fehlen, access:10 ist dazugekommen.
  await f.answer([access('access:10', true), access('access:9', false), item('a')])
  assert.deepEqual(fresh(f.state), ['access:10', 'access:more', 'access:9', 'access:8'])
  assert.deepEqual(earlier(f.state), ['a'])
  assert.equal(f.state.hasUnseen, false)
  f.close()
  f.open()
  await f.answer([access('access:10', false), access('access:9', false), item('a')])
  assert.deepEqual(fresh(f.state), [])
  assert.deepEqual(earlier(f.state), ['access:10', 'access:9', 'a'])
})

test('only what was loaded counts as seen, and opening looks for newer entries', async () => {
  const f = fixture()
  void f.load()
  await f.answer([item('a', true)], '10', '2027-01-01T10:30:00.000000Z')
  f.open()
  assert.deepEqual(f.seenUntil, ['2027-01-01T10:30:00.000000Z'])
  // Ein Zugriff nach dem ersten Laden erscheint beim Öffnen und bleibt bis dahin neu.
  assert.equal(f.requests.length, 2)
  await f.answer([item('access:8', true, { kind: 'access', scope: 'personal', sourceIds: [] }), item('a')], '10', '2027-01-01T12:00:00.000000Z')
  assert.deepEqual(fresh(f.state), ['access:8', 'a'])
  assert.deepEqual(f.seenUntil, ['2027-01-01T10:30:00.000000Z', '2027-01-01T12:00:00.000000Z'])
})

test('times count calendar days in Berlin', () => {
  const now = new Date('2027-01-01T11:00:00Z')
  const time = value => formatNewsTime(value, now)
  assert.equal(time('2027-01-01T10:59:40Z'), 'gerade eben')
  assert.equal(time('2027-01-01T11:05:00Z'), 'gerade eben')
  assert.equal(time('2027-01-01T10:15:00Z'), 'vor 45 Min.')
  assert.equal(time('2027-01-01T09:00:00Z'), 'vor 2 Std.')
  assert.equal(time('2026-12-31T23:30:00Z'), 'vor 11 Std.')
  assert.equal(time('2026-12-31T22:30:00Z'), 'gestern')
  assert.equal(time('2026-12-29T11:00:00Z'), 'vor 3 Tagen')
  assert.equal(time('2026-12-25T11:00:00Z'), 'vor 1 Woche')
  assert.equal(time('2026-12-11T11:00:00Z'), 'vor 3 Wochen')
  assert.equal(time('2026-10-01T11:00:00Z'), '01.10.2026')
})

test('loading alone shows the dot but does not mark anything as seen', async () => {
  const f = fixture()
  void f.load()
  assert.equal(f.state.status, 'loading')
  await f.answer([item('a', true), item('b')])
  assert.equal(f.state.status, 'ready')
  assert.equal(f.state.hasUnseen, true)
  assert.deepEqual(f.marks, [])
})

test('opening marks as seen and keeps the highlight while the view is open', async () => {
  const f = fixture()
  void f.load()
  await f.answer([item('a', true), item('b')])
  f.open()
  assert.equal(f.state.hasUnseen, false)
  assert.deepEqual(fresh(f.state), ['a'])
  assert.deepEqual(earlier(f.state), ['b'])
  assert.deepEqual(f.marks, ['10'])

  // Live-Aktualisierung: der Server kennt „a“ schon als gelesen, „c“ kommt dazu
  void f.load()
  assert.equal(f.state.status, 'ready')
  await f.answer([item('c', true), item('a'), item('b')])
  assert.deepEqual(fresh(f.state), ['c', 'a'])
  assert.equal(f.state.hasUnseen, false)
  assert.deepEqual(f.marks, ['10', '10'])

  f.close()
  f.open()
  assert.deepEqual(fresh(f.state), [])
  assert.deepEqual(earlier(f.state), ['c', 'a', 'b'])
})

test('opening before the data arrived marks it once it is there', async () => {
  const f = fixture()
  void f.load()
  f.open()
  assert.equal(f.requests.length, 1)
  assert.deepEqual(f.marks, [])
  await f.answer([item('a', true)])
  assert.deepEqual(fresh(f.state), ['a'])
  assert.deepEqual(f.marks, ['10'])
})

test('another view does not show the dot again while the server still reports the old state', async () => {
  const seen = { value: [] }
  const page = fixture(seen)
  page.open()
  await page.answer([item('a', true)])
  const bell = fixture(seen)
  void bell.load()
  await bell.answer([item('a', true)])
  assert.equal(bell.state.hasUnseen, false)
  void bell.load()
  await bell.answer([item('a', true, { createdAt: '2027-01-01T12:00:00Z' })])
  assert.equal(bell.state.hasUnseen, true)
})

test('late answers of the previous organization are discarded', async () => {
  const f = fixture()
  void f.load()
  const old = f.requests[0]
  f.setContext({ userId: '1', organizationId: '20' })
  f.invalidate()
  assert.equal(old.signal.aborted, true)
  void f.load()
  old.resolve(response([item('old', true)]))
  await settle()
  assert.equal(f.state.status, 'loading')
  await f.answer([item('new')], '20')
  assert.deepEqual(earlier(f.state), ['new'])
})

test('errors are shown on the first load, a failed refresh keeps the list', async () => {
  const f = fixture()
  void f.load()
  f.requests[0].reject({ statusCode: 403 })
  await settle()
  assert.equal(f.state.status, 'error')
  assert.match(f.state.error, /keinen Zugriff/)
  f.open()
  assert.equal(f.requests.length, 2)
  await f.answer([item('a')])
  void f.load()
  f.requests.at(-1).reject(new Error('offline'))
  await settle()
  assert.equal(f.state.status, 'ready')
  assert.deepEqual(earlier(f.state), ['a'])
})

test('personal news stay single, everything else is bundled per action', () => {
  const inAction = (id, actionId, extra = {}) => item(id, false, { scope: 'action', actionId, actionTitle: `Lager ${actionId}`, kind: 'task', ...extra })
  const { personal, bundles } = groupNews([
    item('r1', true),
    inAction('a1', '7', { kind: 'material', isNew: true }),
    item('p1', false, { scope: 'personal', kind: 'schedule', actor: '' }),
    inAction('b1', '8', { actor: 'Ben' }),
    inAction('a2', '7'),
    item('r2'),
    item('c1', false, { kind: 'action' }),
  ])
  assert.deepEqual(ids(personal), ['p1'])
  assert.deepEqual(Array.from(bundles, b => [b.id, b.title, b.summary, b.newCount, ids(b.items).join()].join(' | ')), [
    'action:7 | Lager 7 | Packliste, Aufgaben | 1 | a1,a2',
    'action:8 | Lager 8 | Ben: Aufgaben | 0 | b1',
    'organization | Neues im Stamm | 2 Rezepte, 1 Aktion | 1 | r1,r2,c1',
  ])
})

test('dismissing hides at once, also after a refresh, and can be undone', async () => {
  const f = fixture()
  void f.load()
  await f.answer([item('a', true, { sourceIds: ['a', 'x'] }), item('b')])
  const dismissed = f.dismiss(['a', 'x'])
  assert.deepEqual(ids(f.state.items), ['b'])
  assert.equal(f.state.hasUnseen, false)
  // Der Server kennt das Löschen noch nicht
  void f.load()
  await f.answer([item('a', true, { sourceIds: ['a', 'x'] }), item('b')])
  assert.deepEqual(ids(f.state.items), ['b'])
  f.changes[0].resolve()
  assert.equal(await dismissed, true)
  // Kommt etwas Neues dazu, erscheint es wieder
  void f.load()
  await f.answer([item('c', true, { sourceIds: ['c'] }), item('b')])
  assert.deepEqual(ids(f.state.items), ['c', 'b'])

  const restored = f.restore(['a', 'x'])
  f.changes[1].resolve()
  assert.equal(await restored, true)
  await f.answer([item('c', true), item('a', true, { sourceIds: ['a', 'x'] }), item('b')])
  assert.deepEqual(ids(f.state.items), ['c', 'a', 'b'])
})

test('a rejected dismissal brings the entry back', async () => {
  const f = fixture()
  void f.load()
  await f.answer([item('a')])
  const result = f.dismiss(['a'])
  assert.deepEqual(ids(f.state.items), [])
  f.changes[0].reject(new Error('offline'))
  assert.equal(await result, false)
  assert.deepEqual(ids(f.state.items), ['a'])
  assert.equal(f.dismissed.value.length, 0)
})

test('accesses stay when everything else is dismissed', async () => {
  const f = fixture()
  void f.load()
  await f.answer([item('access:7', true, { kind: 'access', scope: 'personal', sourceIds: [] }), item('a')])
  void f.dismiss(['a'])
  assert.deepEqual(ids(f.state.items), ['access:7'])
  assert.equal(f.state.hasUnseen, true)
})
