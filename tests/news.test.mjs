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
const { createNewsSession, formatNewsTime, parseNewsResponse } = load('../app/lib/news.ts', {
  '@/lib/format': load('../app/lib/format.ts'),
})

const item = (id, isNew = false, extra = {}) => ({
  id, kind: 'recipe', actor: 'Anna', text: 'hat ein Rezept angelegt', subject: 'Dal',
  createdAt: '2027-01-01T10:00:00Z', link: '/cookbook', isNew, ...extra,
})
const response = (items, organizationId = '10', loadedAt) => ({ organizationId, lastSeenAt: null, loadedAt, items })
const ids = items => Array.from(items, entry => entry.id)
const settle = () => new Promise(resolve => setImmediate(resolve))

function fixture(seen = { value: [] }) {
  let context = { userId: '1', organizationId: '10' }
  const requests = [], marks = [], seenUntil = [], states = []
  const session = createNewsSession(() => context, {
    load: (organizationId, signal) => new Promise((resolve, reject) => requests.push({ organizationId, signal, resolve, reject })),
    markSeen: async (organizationId, until) => { marks.push(organizationId); seenUntil.push(until) },
  }, seen, state => states.push(state))
  return {
    ...session, requests, marks, seenUntil, seen,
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
  for (const extra of [{ id: '' }, { kind: 7 }, { kind: 'neu', id: '' }, { actor: null }, { createdAt: 'gestern' }, { isNew: 1 },
    { link: undefined }, { link: '//example.org' }, { link: '/\\example.org' }, { link: 'https://example.org' }, { link: 'javascript:x()' }])
    assert.throws(() => parseNewsResponse(response([item('a', false, extra)]), '10'), JSON.stringify(extra))
})

test('accesses by tool admins are news with their own icon', () => {
  const access = item('access:7', true, {
    kind: 'access', actor: 'Tina Tool', text: 'hat Zugriff auf eure Organisation gestartet',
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
  const access = (id, isNew) => item(id, isNew, { kind: 'access' })
  void f.load()
  await f.answer([access('access:more', true), access('access:9', true), access('access:8', true), item('a')])
  f.open()
  // Der Server kennt alles als gelesen: Hinweis und ältere Zugriffe fehlen, access:10 ist dazugekommen.
  await f.answer([access('access:10', true), access('access:9', false), item('a')])
  assert.deepEqual(ids(f.state.newItems), ['access:10', 'access:more', 'access:9', 'access:8'])
  assert.deepEqual(ids(f.state.earlierItems), ['a'])
  assert.equal(f.state.hasUnseen, false)
  f.close()
  f.open()
  await f.answer([access('access:10', false), access('access:9', false), item('a')])
  assert.deepEqual(ids(f.state.newItems), [])
  assert.deepEqual(ids(f.state.earlierItems), ['access:10', 'access:9', 'a'])
})

test('only what was loaded counts as seen, and opening looks for newer entries', async () => {
  const f = fixture()
  void f.load()
  await f.answer([item('a', true)], '10', '2027-01-01T10:30:00.000000Z')
  f.open()
  assert.deepEqual(f.seenUntil, ['2027-01-01T10:30:00.000000Z'])
  // Ein Zugriff nach dem ersten Laden erscheint beim Öffnen und bleibt bis dahin neu.
  assert.equal(f.requests.length, 2)
  await f.answer([item('access:8', true, { kind: 'access' }), item('a')], '10', '2027-01-01T12:00:00.000000Z')
  assert.deepEqual(ids(f.state.newItems), ['access:8', 'a'])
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
  assert.deepEqual(ids(f.state.newItems), ['a'])
  assert.deepEqual(ids(f.state.earlierItems), ['b'])
  assert.deepEqual(f.marks, ['10'])

  // Live-Aktualisierung: der Server kennt „a“ schon als gelesen, „c“ kommt dazu
  void f.load()
  assert.equal(f.state.status, 'ready')
  await f.answer([item('c', true), item('a'), item('b')])
  assert.deepEqual(ids(f.state.newItems), ['c', 'a'])
  assert.equal(f.state.hasUnseen, false)
  assert.deepEqual(f.marks, ['10', '10'])

  f.close()
  f.open()
  assert.deepEqual(ids(f.state.newItems), [])
  assert.deepEqual(ids(f.state.earlierItems), ['c', 'a', 'b'])
})

test('opening before the data arrived marks it once it is there', async () => {
  const f = fixture()
  void f.load()
  f.open()
  assert.equal(f.requests.length, 1)
  assert.deepEqual(f.marks, [])
  await f.answer([item('a', true)])
  assert.deepEqual(ids(f.state.newItems), ['a'])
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
  assert.deepEqual(ids(f.state.earlierItems), ['new'])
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
  assert.deepEqual(ids(f.state.earlierItems), ['a'])
})
