import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const ts = createRequire(import.meta.url)('typescript')
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
function load(path, imports = {}, globals = {}) {
  const { outputText } = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const module = { exports: {} }
  runInNewContext(outputText, { module, exports: module.exports, require: name => imports[name] ?? {}, ...globals })
  return module.exports
}

const required = revision => ({ required: true, body: 'Text', revision })
function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
function setup({ frontendOnly = false } = {}) {
  const user = { value: { id: '1' } }
  const states = {}
  const pending = []
  const { useAdminNotice } = load('app/composables/useAdminNotice.ts', {
    'vue': { computed: get => ({ get value() { return get() } }) },
    '@/lib/featureScope': { FEATURE_STATE_PREFIX: 'feature:' },
    '@/services/adminNoticeApi': {
      adminNoticeApi: {
        get: () => { const request = deferred(); pending.push(request); return request.promise },
        acknowledge: revision => { const request = { ...deferred(), revision }; pending.push(request); return request.promise },
      },
    },
  }, {
    useCurrentUser: () => ({ user, frontendOnly }),
    useState: (key, init) => states[key] ??= { value: init() },
  })
  return { user, pending, states, ...useAdminNotice() }
}

test('nothing is cleared until the server says so', async () => {
  const { pending, notice, cleared, load: loadNotice, acknowledge } = setup()
  assert.equal(cleared.value, false)
  const loading = loadNotice()
  assert.equal(cleared.value, false)
  pending[0].resolve(required(3))
  await loading
  assert.equal(cleared.value, false)
  assert.equal(notice.value.revision, 3)

  const saving = acknowledge()
  assert.equal(pending[1].revision, 3)
  assert.equal(cleared.value, false)
  pending[1].resolve()
  await saving
  assert.equal(cleared.value, true)
})

test('a failed acknowledgement keeps the administration closed', async () => {
  const { pending, cleared, load: loadNotice, acknowledge } = setup()
  const loading = loadNotice()
  pending[0].resolve(required(1))
  await loading
  const saving = acknowledge()
  pending[1].reject(new Error('409'))
  await assert.rejects(saving)
  assert.equal(cleared.value, false)
})

test('answers for another account or from an older request are ignored', async () => {
  const { user, pending, notice, load: loadNotice, acknowledge } = setup()
  const first = loadNotice()
  const second = loadNotice()
  pending[1].resolve(required(2))
  await second
  pending[0].resolve({ required: false, body: '', revision: 1 })
  await first
  assert.equal(notice.value.revision, 2)

  const saving = acknowledge()
  user.value = { id: '2' }
  notice.value = null
  pending[2].resolve()
  await saving
  assert.equal(notice.value, null)
})

test('the state belongs to the account, and the demo has no notice', () => {
  const { states } = setup()
  assert.ok(Object.keys(states).every(key => key.startsWith('feature:')))
  assert.equal(setup({ frontendOnly: true }).cleared.value, true)
})

test('a 403 for the notice reopens it from any request', async () => {
  const notice = { value: { required: false, body: '', revision: 1 } }
  const responses = []
  const window = { fetch: async () => responses.shift(), location: new URL('https://tool.example/admin') }
  const { expireAdminNotice } = load('app/composables/useAdminNotice.ts')
  load('app/plugins/administration-guards.client.ts', {
    '@/composables/useAdminNotice': { useAdminNoticeState: () => notice, expireAdminNotice },
    '@/composables/useOrganizationAccess': { useOrganizationAccessState: () => ({ value: null }) },
    '@/composables/useTemporaryOrganization': { useTemporaryAccessCheck: () => () => {} },
  }, { window, URL, defineNuxtPlugin: run => run() })
  const answer = (status, body) => {
    responses.push(new Response(body, { status }))
    return window.fetch('/api/platform/users')
  }

  for (const [status, body] of [
    [200, '{"errorCode":"ADMIN_NOTICE_REQUIRED"}'], [403, '{"errorCode":"ACCESS_DENIED"}'], [403, '<html>'], [403, 'null'],
  ]) {
    await answer(status, body)
    await new Promise(setImmediate)
    assert.notEqual(notice.value, null, body)
  }
  const response = await answer(403, '{"errorCode":"ADMIN_NOTICE_REQUIRED"}')
  await new Promise(setImmediate)
  assert.equal(notice.value, null)
  assert.equal((await response.json()).errorCode, 'ADMIN_NOTICE_REQUIRED')

  // Mehrere gleichzeitige Ablehnungen laden einen schon gezeigten Hinweis nicht neu.
  notice.value = required(2)
  await answer(403, '{"errorCode":"ADMIN_NOTICE_REQUIRED"}')
  await new Promise(setImmediate)
  assert.equal(notice.value.revision, 2)
})

test('every administration page waits for the notice', () => {
  const page = read('app/components/administration/AdministrationPage.vue')
  assert.match(page, /<AdminNoticeGate v-if="location">\s*<slot :tab=[^>]+>\s*<\/AdminNoticeGate>/)
  assert.match(read('app/pages/toolverwaltung/organisationen/[id].vue'), /<AdminNoticeGate>/)
  for (const file of ['pages/toolverwaltung/organisationen/[id].vue', 'composables/usePendingAccountRequestCount.ts', 'composables/usePendingPlatformRequestCount.ts'])
    assert.match(read(`app/${file}`), /cleared\.value/, file)
})
