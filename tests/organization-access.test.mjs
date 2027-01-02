import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const backend = fileURLToPath(new URL('../backend/', import.meta.url))
const controllers = readdirSync(join(backend, 'Controllers'))
  .map(file => ({ file, source: readFileSync(join(backend, 'Controllers', file), 'utf8') }))
const guarded = controllers.filter(({ source }) => /\[RequirePasswordConfirmation\]\r?\npublic sealed class/.test(source))

// Attribute und Parameterliste je Aktion, Routen mit aufgelösten Konstanten.
function actionsOf({ file, source }) {
  const constants = new Map([...source.matchAll(/const string (\w+) = "([^"]*)"/g)].map(match => [match[1], match[2]]))
  const prefix = source.match(/\[Route\("([^"]*)"\)\]/)?.[1] ?? ''
  const body = source.slice(source.indexOf(': ControllerBase') < 0 ? source.indexOf(':ControllerBase') : source.indexOf(': ControllerBase'))
  return [...body.matchAll(/((?:^[ \t]*\[[^\n]+\]\r?\n)+)[ \t]*public [^(\n]+\(([\s\S]*?)\)\s*(?:=>|\{)/gm)]
    .filter(([, attributes]) => /\[Http/.test(attributes))
    .map(([, attributes, parameters]) => {
      const [, literal, constant] = attributes.match(/\[Http\w+(?:\((?:"([^"]*)"|(\w+))\))?\]/)
      const path = literal ?? constants.get(constant) ?? ''
      const route = /^[~/]/.test(path) ? path.replace(/^~?\//, '') : [prefix, path].filter(Boolean).join('/')
      return { file, route, attributes, parameters }
    })
}
const actions = guarded.flatMap(actionsOf)

test('every action of the guarded controllers is recognised', () => {
  assert.ok(guarded.length >= 10)
  const endpoints = guarded.reduce((sum, { source }) => sum + source.match(/\[Http\w+/g).length, 0)
  assert.equal(actions.length, endpoints)
})

test('the access filter runs for every controller', () => {
  const program = readFileSync(join(backend, 'Program.cs'), 'utf8')
  assert.ok(program.includes('AddControllers(options => options.Filters.Add<OrganizationAccessFilter>())'))
})

test('the filter sees the organization of every guarded route', () => {
  const routes = actions.filter(({ route }) => /organizationId/i.test(route))
  assert.ok(routes.length > 30)
  for (const { file, route, parameters } of routes) {
    assert.match(route, /\{organizationId\}/, `${file}: ${route}`)
    assert.match(parameters, /\b(?:ulong|string) organizationId\b/, `${file}: ${route}`)
  }
})

test('only the access grant endpoints and the own memberships work without a grant', () => {
  const exempt = controllers.flatMap(({ source }) => source.match(/\[AllowWithoutOrganizationAccess\]/g) ?? [])
  assert.equal(exempt.length, 4)
  assert.deepEqual(
    actions.filter(({ attributes }) => attributes.includes('[AllowWithoutOrganizationAccess]')).map(({ route }) => route).sort(),
    ['api/platform/access-grants', 'api/platform/access-memberships', 'api/platform/organizations/{organizationId}/access-grant',
      'api/platform/organizations/{organizationId}/access-grant'],
  )
})

test('the access API keeps IDs as text and never caches', async () => {
  const ts = createRequire(import.meta.url)('typescript')
  const source = readFileSync(new URL('../app/services/organizationAccessApi.ts', import.meta.url), 'utf8')
  const calls = []
  const module = { exports: {} }
  runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { module, exports: module.exports, $fetch: async (url, options) => { calls.push({ url, ...options }) } })
  const { organizationAccessApi: api } = module.exports
  const id = '18446744073709551614'
  await api.create(id, { reason: 'Rückfrage zum Lager', minutes: 30 })
  await api.listActive()
  await api.end(id)
  await api.history(id, '9')
  await api.activities(id, '7', '8')
  await api.listMemberships()
  assert.deepEqual(calls.map(({ method = 'GET', url }) => `${method} ${url}`), [
    `POST /api/platform/organizations/${id}/access-grant`, 'GET /api/platform/access-grants',
    `DELETE /api/platform/organizations/${id}/access-grant`,
    `GET /api/organizations/${id}/access-history`, `GET /api/organizations/${id}/access-history/7/activities`,
    'GET /api/platform/access-memberships',
  ])
  assert.deepEqual({ ...calls[0].body }, { reason: 'Rückfrage zum Lager', minutes: 30 })
  assert.equal(calls[3].query.beforeId, '9')
  assert.equal(calls[4].query.beforeId, '8')
  assert.ok(calls.every(call => call.cache === 'no-store' && call.retry === 0))
})

// Warnfenster und laufender Zugriff.
const require = createRequire(import.meta.url)
const vue = require('vue')
function load(path, imports = {}, globals = {}) {
  const ts = require('typescript')
  const { outputText } = ts.transpileModule(readFileSync(new URL('../' + path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const defaults = { 'vue-sonner': { toast: { dismiss() {} } } }
  const module = { exports: {} }
  runInNewContext(outputText, { module, exports: module.exports, require: name => imports[name] ?? defaults[name] ?? {}, ...globals })
  return module.exports
}
const lib = load('app/lib/organizationAccess.ts')
const settle = () => new Promise(setImmediate)
const apiError = (statusCode, errorCode) => Object.assign(new Error(errorCode), { statusCode, data: { errorCode, detail: errorCode } })
const reason = 'Rückfrage zum Lager'
const [a, b] = [{ id: '5', name: 'Stamm A' }, { id: '6', name: 'Stamm B' }]

function setup({ frontendOnly = false } = {}) {
  const user = vue.ref({ id: '1', organizations: [{ id: '2' }] })
  const clock = { now: 1000 }
  const states = {}
  const calls = []
  const answers = {
    list: async () => [],
    memberships: async () => [],
    create: async (organizationId, { minutes }) => ({ organizationId, remainingSeconds: minutes * 60 }),
    end: async () => {},
    fetchUser: async () => true,
  }
  const call = name => (...args) => { calls.push([name, ...args]); return answers[name](...args) }
  const composable = load('app/composables/useOrganizationAccess.ts', {
    'vue': vue,
    '@/lib/featureScope': { FEATURE_STATE_PREFIX: 'feature:' },
    '@/lib/organizationAccess': lib,
    '@/services/organizationAccessApi': {
      organizationAccessApi: {
        listActive: call('list'), listMemberships: () => answers.memberships(), create: call('create'), end: call('end'),
      },
    },
  }, {
    performance: { now: () => clock.now },
    useCurrentUser: () => ({ user, frontendOnly, fetchUser: call('fetchUser') }),
    useState: (key, init) => states[key] ??= vue.ref(init()),
  })
  const access = composable.useOrganizationAccess()
  const shown = () => access.pending.value?.name ?? null
  const names = () => calls.map(([name]) => name)
  return { user, clock, states, calls, names, answers, composable, shown, ...access }
}

test('a reason has 10 to 500 characters and there are three durations', () => {
  for (const invalid of ['', '123456789', ' '.repeat(20), `  ${'x'.repeat(9)}  `, 'x'.repeat(501), 'Erste Zeile\nzweite Zeile'])
    assert.equal(typeof lib.accessReasonError(invalid), 'string', JSON.stringify(invalid))
  for (const valid of ['x'.repeat(10), 'x'.repeat(500), `  ${'x'.repeat(500)}\n`]) assert.equal(lib.accessReasonError(valid), null)
  assert.deepEqual(Array.from(lib.accessDurations, ({ minutes, label }) => [minutes, label]),
    [[30, '30 Minuten'], [60, '1 Stunde'], [240, '4 Stunden']])
})

test('an organization is foreign without an active membership', () => {
  assert.equal(lib.isForeignOrganization('2', ['1', '2']), false)
  assert.equal(lib.isForeignOrganization('3', ['1', '2']), true)
  assert.equal(lib.isForeignOrganization('3', []), true)
})

test('tool admins cannot pick foreign organizations for their own account', () => {
  const ids = own => Array.from(lib.assignableOrganizations([a, b], own, ['6']), ({ id }) => id)
  assert.deepEqual(ids(true), ['6'])
  assert.deepEqual(ids(false), ['5', '6'])
})

test('the remaining time never shows more precision than it has', () => {
  assert.deepEqual([14400, 11520, 3600, 3599, 1800, 61, 60, 59, 1].map(lib.formatRemainingTime), [
    'Noch 4 Std.', 'Noch 3 Std. 12 Min.', 'Noch 1 Std.', 'Noch 1 Std.', 'Noch 30 Min.', 'Noch 2 Min.', 'Noch 1 Min.', 'Noch 59 Sek.', 'Noch 1 Sek.',
  ])
})

test('members and the demo never see the modal or send a request', async () => {
  const member = setup()
  assert.equal(await member.ensureAccess({ id: '2', name: 'Eigene' }), true)
  // Die eigene Organisation wurde gesperrt und fehlt in der Liste: erst der Server entscheidet neu.
  member.user.value = { id: '1', organizations: [] }
  assert.equal(member.hasAccess('2'), true)
  const demo = setup({ frontendOnly: true })
  assert.equal(await demo.ensureAccess(a), true)
  assert.equal(demo.hasAccess(a.id), true)
  await demo.reloadGrants()
  assert.deepEqual([...member.calls, ...demo.calls], [])
})

test('two calls at the same time open one modal and both continue', async () => {
  const { ensureAccess, startAccess, hasAccess, remainingSeconds, shown, calls, names, states } = setup()
  const both = Promise.all([ensureAccess(a), ensureAccess(a)])
  await settle()
  assert.equal(shown(), 'Stamm A')
  assert.equal(states['feature:organization-access'].value.requests.length, 1)
  assert.equal(hasAccess(a.id), false)
  await startAccess(`  ${reason} `, 30)
  assert.deepEqual(await both, [true, true])
  assert.equal(shown(), null)
  assert.equal(remainingSeconds(a.id), 1800)
  assert.deepEqual(names(), ['list', 'create'])
  assert.deepEqual({ ...calls[1][2] }, { reason, minutes: 30 })
  assert.equal(await ensureAccess(a), true)
  assert.equal(calls.length, 2)
})

test('a grant from another tab is used without asking', async () => {
  const { answers, ensureAccess, clock, remainingSeconds, shown } = setup()
  answers.list = async () => { clock.now += 2000; return [{ organizationId: a.id, remainingSeconds: 60 }] }
  assert.equal(await ensureAccess(a), true)
  assert.equal(shown(), null)
  // Die Dauer der Anfrage geht zulasten der Restzeit.
  assert.equal(remainingSeconds(a.id), 58)
})

test('the modal opens again after the access has run out', async () => {
  const { ensureAccess, startAccess, clock, tick, hasAccess, shown } = setup()
  const first = ensureAccess(a)
  await settle()
  await startAccess(reason, 30)
  await first
  const visible = vue.computed(() => hasAccess(a.id))
  clock.now += 1799_000
  tick()
  assert.equal(visible.value, true)
  clock.now += 1000
  tick()
  assert.equal(visible.value, false)
  void ensureAccess(a)
  await settle()
  assert.equal(shown(), 'Stamm A')
})

test('different organizations are asked one after the other, cancelling ends only the shown one', async () => {
  const { ensureAccess, startAccess, cancelAccess, cancelAll, shown } = setup()
  const [first, second] = [ensureAccess(a), ensureAccess(b)]
  await settle()
  assert.equal(shown(), 'Stamm A')
  cancelAccess()
  assert.equal(await first, false)
  assert.equal(shown(), 'Stamm B')
  await startAccess(reason, 60)
  assert.equal(await second, true)
  const open = Promise.all([ensureAccess(a), ensureAccess({ id: '7', name: 'C' })])
  await settle()
  cancelAll()
  assert.deepEqual(await open, [false, false])
  assert.equal(shown(), null)
})

test('an account change empties the state and ends open questions', async () => {
  const { user, states, answers, ensureAccess, startAccess, hasAccess, shown } = setup()
  const granted = ensureAccess(b)
  await settle()
  await startAccess(reason, 30)
  await granted
  let answer
  answers.create = () => new Promise((resolve) => { answer = resolve })
  const waiting = ensureAccess(a)
  await settle()
  const saving = startAccess(reason, 30)
  // So räumt useCurrentUser auf: erst der Zustand, dann das Konto.
  states['feature:organization-access'].value = undefined
  user.value = { id: '9', organizations: [] }
  assert.equal(await waiting, false)
  answer({ organizationId: a.id, remainingSeconds: 1800 })
  await saving
  assert.equal(hasAccess(a.id), false)
  assert.equal(hasAccess(b.id), false)
  assert.equal(shown(), null)
})

test('an error keeps the question open, a new membership continues', async () => {
  const { answers, ensureAccess, startAccess, hasAccess, names, shown } = setup()
  const waiting = ensureAccess(a)
  await settle()
  answers.create = async () => { throw apiError(400, 'INVALID_REASON') }
  await assert.rejects(startAccess(reason, 30), /INVALID_REASON/)
  assert.equal(shown(), 'Stamm A')
  answers.create = async () => { throw apiError(409, 'ORGANIZATION_ACCESS_NOT_NEEDED') }
  await startAccess(reason, 30)
  assert.equal(await waiting, true)
  assert.equal(names().at(-1), 'fetchUser')
  assert.equal(hasAccess(a.id), true)
})

test('a member of a suspended organization is not asked for a reason', async () => {
  // Das Konto nennt nur aktive Organisationen; die Mitgliedschaft in Stamm A meldet das Backend eigens.
  const { user, answers, ensureAccess, hasAccess, names, shown } = setup()
  answers.memberships = async () => [a.id]
  assert.equal(await Promise.race([ensureAccess(a), settle().then(() => shown())]), true)
  assert.equal(hasAccess(a.id), true)
  assert.deepEqual(names(), ['list'])
  // Auswählbar wird die Organisation dadurch nicht, und andere bleiben fremd.
  assert.deepEqual(user.value.organizations, [{ id: '2' }])
  const other = ensureAccess(b)
  await settle()
  assert.equal(shown(), 'Stamm B')
  void other
})

test('a membership that ended is foreign again after a rejection', async () => {
  const { states, answers, composable, ensureAccess, hasAccess, shown } = setup()
  answers.memberships = async () => [a.id]
  void ensureAccess(a)
  await settle()
  assert.equal(hasAccess(a.id), true)
  composable.rejectOrganizationAccess({ get value() { return Object.values(states)[0].value } })
  answers.memberships = async () => []
  void ensureAccess(a)
  await settle()
  assert.equal(shown(), 'Stamm A')
})

test('without an answer about memberships the known ones stay', async () => {
  const { answers, ensureAccess, reloadGrants, hasAccess } = setup()
  answers.memberships = async () => [a.id]
  void ensureAccess(a)
  await settle()
  answers.memberships = async () => { throw apiError(500, 'X') }
  await reloadGrants()
  assert.equal(hasAccess(a.id), true)
})

test('ending the access closes the organization, also after a failed attempt', async () => {
  const { answers, ensureAccess, startAccess, endAccess, hasAccess } = setup()
  const waiting = ensureAccess(a)
  await settle()
  await startAccess(reason, 30)
  await waiting
  answers.end = async () => { throw apiError(500, 'X') }
  await assert.rejects(endAccess(a.id))
  assert.equal(hasAccess(a.id), true)
  answers.end = async () => {}
  await endAccess(a.id)
  assert.equal(hasAccess(a.id), false)
})

async function grantedSetup() {
  const access = setup()
  const waiting = access.ensureAccess(a)
  await settle()
  await access.startAccess(reason, 30)
  await waiting
  return access
}

test('a page load refused by the server asks again and runs once more', async () => {
  const { withAccess, startAccess, shown, names } = await grantedSetup()
  let loads = 0
  const loading = withAccess([a], async () => {
    if (!loads++) throw apiError(403, 'ORGANIZATION_ACCESS_REQUIRED')
    return 'Daten'
  }, { reload: true })
  await settle()
  assert.equal(shown(), 'Stamm A')
  assert.ok(names().includes('fetchUser'))
  await startAccess(reason, 30)
  assert.equal(await loading, 'Daten')
  assert.equal(loads, 2)
})

test('a refused write asks again but is never repeated', async () => {
  const { withAccess, startAccess, shown } = await grantedSetup()
  let writes = 0
  const saving = withAccess([a], async () => { writes++; throw apiError(403, 'ORGANIZATION_ACCESS_REQUIRED') })
  const failed = assert.rejects(saving, error => /erneut/.test(error.data.detail))
  await settle()
  assert.equal(shown(), 'Stamm A')
  await startAccess(reason, 30)
  await failed
  assert.equal(writes, 1)
})

test('other errors do not ask, and cancelling one of several organizations stops everything', async () => {
  const { withAccess, startAccess, cancelAccess, shown } = setup()
  await assert.rejects(withAccess([], async () => { throw apiError(403, 'ACCESS_DENIED') }), /ACCESS_DENIED/)
  assert.equal(shown(), null)
  let writes = 0
  const saving = withAccess([a, b], async () => { writes++ })
  const declined = assert.rejects(saving, lib.AccessDeclinedError)
  await settle()
  await startAccess(reason, 30)
  await settle()
  assert.equal(shown(), 'Stamm B')
  cancelAccess()
  await declined
  assert.equal(writes, 0)
})

test('a 403 from any API request drops the local access, and only from there', async () => {
  const { composable, states, hasAccess, ensureAccess, answers } = await grantedSetup()
  const responses = []
  const window = { fetch: async () => responses.shift(), location: new URL('https://tool.example/admin') }
  load('app/plugins/administration-guards.client.ts', {
    '@/composables/useAdminNotice': { useAdminNoticeState: () => ({ value: null }), expireAdminNotice() {} },
    '@/composables/useOrganizationAccess': composable,
    '@/lib/organizationAccess': lib,
    '@/composables/useTemporaryOrganization': { useTemporaryAccessCheck: () => () => {} },
  }, { window, URL, defineNuxtPlugin: run => run(), useState: key => states[key] })
  const refuse = async (input) => {
    responses.push(new Response('{"errorCode":"ORGANIZATION_ACCESS_REQUIRED"}', { status: 403 }))
    await window.fetch(input)
    await settle()
  }
  for (const input of ['https://other.example/api/x', '/other', '/apix']) {
    await refuse(input)
    assert.equal(hasAccess(a.id), true, input)
  }
  for (const input of ['/api/platform/users/3', new URL('https://tool.example/api/x'), new Request('https://tool.example/api/x')]) {
    await refuse(input)
    assert.equal(hasAccess(a.id), false)
    // Die Freigabe läuft noch: Der Server bestätigt sie ohne neue Frage.
    answers.list = async () => [{ organizationId: a.id, remainingSeconds: 60 }]
    assert.equal(await ensureAccess(a), true)
  }
})

test('the global views ask before every request that needs a grant', () => {
  const source = path => readFileSync(new URL(`../app/${path}`, import.meta.url), 'utf8')
  const wrapped = {
    'components/administration/AccountRequestsView.vue': ['accountRequestApi.approve(', 'accountRequestApi.reject(', 'accountRequestApi.deleteNewOrganizationRequest('],
    'components/administration/AuditLogView.vue': ['auditLogApi.list(', 'auditLogApi.filters(', 'auditLogApi.detail('],
    'components/user-management/UserManagementView.vue': ['api.list(', 'api.create(', 'api.update(', 'api.addMember(', 'api.remove('],
  }
  for (const [file, requests] of Object.entries(wrapped)) {
    for (const request of requests) {
      const text = source(file)
      assert.equal(text.split(request).length, 2, `${file}: ${request}`)
      assert.match(text.slice(0, text.indexOf(request)), /withAccess\([^\n]*,\s*\(\) =>\s*$/, `${file}: ${request}`)
    }
  }
  assert.match(source('layouts/default.vue'), /<OrganizationAccessModal \/>/)
})

// Ansicht einer Organisation mit einem Dialog darin, ohne DOM gerendert.
async function setupGate({ leave } = {}) {
  const access = await grantedSetup()
  const dismissed = []
  const { useOrganizationAccessGate, useAccessibleDialog } = load('app/composables/useOrganizationAccessGate.ts', {
    vue, 'vue-sonner': { toast: { dismiss: id => dismissed.push(id) } },
  }, {
    useOrganizationAccess: () => access,
    useCurrentUser: () => ({ user: access.user }),
  })
  const organization = vue.ref(a)
  const dialog = vue.ref(true)
  const left = []
  let gate, visible
  const Panel = { setup() { visible = useAccessibleDialog(dialog); return () => null } }
  const Page = { setup() {
    gate = useOrganizationAccessGate(organization, leave ?? (() => { left.push(access.shown()) }))
    return () => vue.h(Panel)
  } }
  const node = () => ({})
  const app = vue.createRenderer({
    createElement: node, createText: node, createComment: node, insert() {}, remove() {}, patchProp() {},
    setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null,
  }).createApp(Page)
  app.mount({})
  const expire = async () => { access.clock.now += 1800_000; access.tick(); await settle() }
  return { ...access, app, gate, visible, dialog, left, expire, dismissed }
}

test('expiry hides the page and its open dialogs, a renewal brings both back unchanged', async () => {
  const { gate, visible, dialog, expire, shown, startAccess, left } = await setupGate()
  assert.deepEqual([gate.accessible.value, visible.value], [true, true])
  await expire()
  assert.deepEqual([gate.accessible.value, visible.value, shown()], [false, false, 'Stamm A'])
  // Das Ausblenden meldet der Dialog als Schließen; das darf die Eingaben nicht aufräumen.
  visible.value = false
  assert.equal(dialog.value, true)
  await startAccess(reason, 30)
  await settle()
  assert.deepEqual([gate.accessible.value, visible.value, left.length], [true, true, 0])
  visible.value = false
  assert.equal(dialog.value, false)
})

test('messages about the organization disappear with the access', async () => {
  // Der Toaster liegt außerhalb der Seite, seine Hinweise nennen aber Material und Aufgaben und bieten „Rückgängig“ an.
  const { dismissed, expire, startAccess } = await setupGate()
  assert.equal(dismissed.length, 0)
  await expire()
  assert.deepEqual(dismissed, [undefined])
  await startAccess(reason, 30)
  await settle()
  assert.equal(dismissed.length, 1)
})

test('cancelling a renewal leaves only after the question is gone, and staying can start again', async () => {
  const { gate, visible, dialog, expire, shown, startAccess, cancelAccess, left } = await setupGate()
  await expire()
  cancelAccess()
  await settle()
  // Das Verlassen wurde hier von der Nachfrage zu ungespeicherten Eingaben aufgehalten.
  assert.deepEqual(left, [null])
  assert.deepEqual([gate.accessible.value, visible.value, dialog.value, shown()], [false, false, true, null])
  void gate.resume()
  await settle()
  assert.equal(shown(), 'Stamm A')
  await startAccess(reason, 30)
  await settle()
  assert.deepEqual([gate.accessible.value, visible.value], [true, true])
})

test('ending leaves without asking for a new reason, a failure keeps the page', async () => {
  const { gate, answers, shown, left } = await setupGate()
  answers.end = async () => { throw apiError(500, 'X') }
  await assert.rejects(gate.end())
  assert.deepEqual([gate.accessible.value, gate.ending.value, left.length], [true, false, 0])
  answers.end = async () => {}
  await gate.end()
  await settle()
  assert.deepEqual([gate.accessible.value, gate.ending.value, shown(), left], [false, false, null, [null]])
})

test('an account change or a closed page does not navigate', async () => {
  const changed = await setupGate()
  await changed.expire()
  changed.user.value = { id: '9', organizations: [] }
  await settle()
  const closed = await setupGate()
  await closed.expire()
  closed.app.unmount()
  closed.cancelAll()
  await settle()
  assert.deepEqual([...changed.left, ...closed.left], [])
})

test('dialogs outside an organization page are not affected', () => {
  const { useAccessibleDialog } = load('app/composables/useOrganizationAccessGate.ts', { vue })
  const dialog = vue.ref(true)
  let visible
  vue.createApp({}).runWithContext(() => { visible = useAccessibleDialog(dialog) })
  assert.equal(visible.value, true)
  visible.value = false
  assert.equal(dialog.value, false)
})

test('every dialog and menu on the organization page closes with the access, and dialog input is guarded', () => {
  const source = path => readFileSync(new URL(`../app/components/${path}`, import.meta.url), 'utf8')
  const users = source('user-management/UserManagementView.vue')
  const roles = source('user-management/MemberRolesModal.vue')
  for (const name of ['modalOpen', 'confirmationOpen']) assert.match(users, new RegExp(`useAccessibleDialog\\(${name}\\)`))
  for (const text of [users, roles, source('administration/AuditLogView.vue'), source('administration/PlatformOrganizationDetailsPanel.vue')]) {
    for (const [, model] of text.matchAll(/<(?:AppModal|ConfirmDialog)[^>]*?v-model:open="(\w+)"/g)) assert.match(model, /^visible/)
  }
  for (const text of [users, roles]) assert.match(text, /<UnsavedChangesGuard :dirty="\w+" \/>/)
})

// UnsavedChangesGuard mit nachgebautem ConfirmDialog, ohne DOM gerendert.
function loadDraftGuard({ gateModule, leaveGuards = [], navigate = async () => {} } = {}) {
  const ts = require('typescript')
  const sfc = require('vue/compiler-sfc')
  const { descriptor } = sfc.parse(readFileSync(new URL('../app/components/administration/UnsavedChangesGuard.vue', import.meta.url), 'utf8'))
  const { content } = sfc.compileScript(descriptor, { id: 'guard', inlineTemplate: true })
  const mounts = []
  const ConfirmDialog = {
    props: ['open'], emits: ['update:open', 'confirm'],
    setup(props, { emit }) {
      // Wie im Browser schließt auch „Verwerfen“ den Dialog.
      const close = (confirm) => { if (confirm) emit('confirm'); emit('update:open', false) }
      mounts.push({ openAtMount: props.open, isOpen: () => props.open, close })
      return () => null
    },
  }
  const module = { exports: {} }
  runInNewContext(ts.transpileModule(content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, {
    module, exports: module.exports,
    require: name => name === 'vue' ? vue : name.endsWith('ConfirmDialog.vue') ? { __esModule: true, default: ConfirmDialog } : {},
    window: { addEventListener() {}, removeEventListener() {} },
    onBeforeRouteLeave: run => leaveGuards.push(run), onBeforeRouteUpdate() {}, navigateTo: navigate,
    useDraftGuard: gateModule?.useDraftGuard ?? (() => {}), provideAlwaysAccessible() {},
  })
  return { Guard: module.exports.default, mounts, leaveGuards, shown: () => mounts.at(-1) }
}
function mountWithoutDom(component) {
  const node = () => ({})
  const app = vue.createRenderer({
    createElement: node, createText: node, createComment: node, insert() {}, remove() {}, patchProp() {},
    setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null,
  }).createApp(component)
  app.mount({})
  return app
}

test('the discard question is mounted anew each time, so it lies above modals opened meanwhile', async () => {
  const { Guard, mounts, shown } = loadDraftGuard()
  const guard = vue.ref()
  mountWithoutDom({ render: () => vue.h(Guard, { dirty: true, ref: guard }) })
  let runs = 0
  for (const confirm of [false, true]) {
    const before = mounts.length
    guard.value.guard(() => { runs++ })
    await settle()
    assert.ok(mounts.length > before)
    assert.equal(shown().openAtMount, true)
    shown().close(confirm)
    await settle()
    assert.equal(shown().isOpen(), false)
    assert.equal(runs, confirm ? 1 : 0)
  }
  // Abbruch und Ausführung vergessen die Aktion.
  shown().close(true)
  await settle()
  assert.equal(runs, 1)
})

async function setupDraftPage() {
  const access = await grantedSetup()
  const gateModule = load('app/composables/useOrganizationAccessGate.ts', { vue }, {
    useOrganizationAccess: () => access, useCurrentUser: () => ({ user: access.user }),
  })
  const question = loadDraftGuard({ gateModule })
  const organization = vue.ref(a)
  const dirty = vue.ref(true)
  const left = []
  let gate
  mountWithoutDom({ setup() {
    // Wie der Router: Die Wächter entscheiden, ob die Seite verlassen wird.
    gate = gateModule.useOrganizationAccessGate(organization, () => {
      left.push(question.leaveGuards.every(run => run({ fullPath: '/liste' }) === true))
    })
    return () => vue.h(question.Guard, { dirty: dirty.value })
  } })
  return { ...access, question, dirty, left, gate }
}

test('ending the access asks about drafts first, staying keeps access and draft', async () => {
  const { gate, question, names, hasAccess, left } = await setupDraftPage()
  const staying = gate.end()
  await settle()
  assert.equal(question.shown().isOpen(), true)
  assert.ok(!names().includes('end'))
  question.shown().close(false)
  await staying
  assert.deepEqual([names().includes('end'), hasAccess(a.id), gate.ending.value, left.length], [false, true, false, 0])

  const ending = gate.end()
  await settle()
  question.shown().close(true)
  await ending
  // Nach dem Verwerfen folgt keine zweite Frage.
  assert.deepEqual([names().filter(name => name === 'end').length, left, question.shown().isOpen()], [1, [true], false])
})

test('a failed end after discarding keeps the draft guarded, and without a draft nothing is asked', async () => {
  const { gate, question, answers, dirty, left } = await setupDraftPage()
  answers.end = async () => { throw apiError(500, 'X') }
  const failed = assert.rejects(gate.end())
  await settle()
  question.shown().close(true)
  await failed
  assert.equal(question.leaveGuards[0]({ fullPath: '/liste' }), false)
  await settle()
  question.shown().close(false)
  await settle()
  answers.end = async () => {}
  dirty.value = false
  await settle()
  const before = question.mounts.length
  await gate.end()
  assert.deepEqual([question.mounts.length, left], [before, [true]])
})

test('a renewal question during the discard question does not end the access later', async () => {
  const { gate, question, clock, tick, cancelAccess, names, left } = await setupDraftPage()
  const ending = gate.end()
  await settle()
  clock.now += 1800_000
  tick()
  await settle()
  cancelAccess()
  await settle()
  await ending
  assert.deepEqual([left, names().includes('end'), question.shown().isOpen()], [[], false, true])
})

// Temporäre Organisation: echte Composables zusammen, nur Nuxt und die Schnittstellen sind nachgebaut.
const own = { id: '2', name: 'Eigene', roles: ['Mitglied'], permissions: ['Own.view'] }
const second = { id: '3', name: 'Zweite', roles: ['Leser'], permissions: [] }
const temporary = (seconds = 1800) => ({ id: a.id, name: a.name, roles: ['OrganizationAdmin'], permissions: ['Material.all'], temporaryAccessSeconds: seconds })

function setupApp({ organizations = [own], cookie, platformRoles = ['PlatformAdmin'], password = 600 } = {}) {
  const clock = { now: 1000 }
  const states = {}
  const calls = []
  const toasts = []
  const server = { organizations, platformRoles, password, grants: () => [], end: async () => {}, active: true }
  // Wie in Nuxt: Eine Instanz gehört zum Bereich ihrer Komponente und schreibt nach deren Abbau nicht mehr.
  const jar = vue.ref(cookie)
  const appScope = vue.effectScope(true)
  const useCookie = () => {
    const instance = vue.ref(jar.value)
    vue.watch(jar, (value) => { instance.value = value }, { flush: 'sync' })
    vue.watch(instance, (value) => { jar.value = value }, { flush: 'sync' })
    return instance
  }
  const api = {
    listActive: async () => { calls.push('list'); return server.grants() },
    listMemberships: async () => [],
    create: async (organizationId, { minutes }) => {
      calls.push('create')
      if (server.active) server.organizations = [...server.organizations.filter(({ id }) => id !== organizationId), temporary(minutes * 60)]
      return { organizationId, remainingSeconds: minutes * 60 }
    },
    end: async (id) => {
      calls.push('end')
      await server.end()
      server.organizations = server.organizations.filter(org => org.id !== id)
    },
  }
  const route = vue.reactive({ path: '/actions' })
  const router = { currentRoute: vue.computed(() => route), blocked: false }
  const globals = {
    performance: { now: () => clock.now }, structuredClone,
    useState: (key, init) => states[key] ??= vue.ref(init?.()),
    clearNuxtState: (match) => { for (const key in states) if (match(key)) states[key].value = undefined },
    useNuxtApp: () => ({ runWithContext: run => vue.getCurrentScope() ? run() : appScope.run(run) }),
    useRuntimeConfig: () => ({ public: {} }),
    useCookie,
    useRequestFetch: () => async () => {
      calls.push('me')
      return { authenticated: true, passwordConfirmedSeconds: server.password, user: {
        id: '1', firstName: 'A', lastName: 'B', platformRoles: server.platformRoles, platformPermissions: [], organizations: structuredClone(server.organizations),
      } }
    },
    useRoute: () => route, useRouter: () => router, navigateTo: path => router.push(path),
    useCurrentUser: () => current.useCurrentUser(),
  }
  const passwordModule = load('app/composables/usePasswordConfirmation.ts', { vue }, globals)
  const access = load('app/composables/useOrganizationAccess.ts', {
    vue, '@/lib/featureScope': { FEATURE_STATE_PREFIX: 'feature:' }, '@/lib/organizationAccess': lib,
    '@/services/organizationAccessApi': { organizationAccessApi: api },
  }, globals)
  const current = loadClient('app/composables/useCurrentUser.ts', {
    vue, '@/lib/featureScope': { FEATURE_STATE_PREFIX: 'feature:' }, '@/lib/organizationAccess': lib,
    '@/lib/profileImages': { defaultAvatar: '' }, '@/composables/useOrganizationAccess': access,
    '@/composables/usePasswordConfirmation': passwordModule,
  }, globals)
  Object.assign(globals, access, current, passwordModule)
  Object.assign(globals, load('app/composables/useOrganizationAccessGate.ts', { vue }, globals))
  const failures = { isNavigationFailure: (failure, type) => !!failure && (type === undefined || failure.type === type), NavigationFailureType: { duplicated: 16 } }
  Object.assign(globals, load('app/composables/useOrganizationSwitch.ts', {
    vue, 'vue-sonner': { toast: { error: text => toasts.push(text) } }, 'vue-router': failures,
    '@/lib/homePath': { HOME_ROUTE: '/' }, '@/lib/organizationAccess': lib,
    '@/lib/administrationTabs': { platformOrganizationsPath: '/toolverwaltung?tab=organisationen' },
  }, globals))
  Object.assign(globals, load('app/composables/useTemporaryOrganization.ts', {
    vue, 'vue-sonner': { toast: { error: text => toasts.push(text) } }, '@/lib/organizationAccess': lib,
    '@/lib/administrationTabs': { platformOrganizationPath: id => `/toolverwaltung/organisationen/${id}` },
  }, globals))
  const visited = []
  // Wie der Router: Die Middleware lädt das Konto bei jedem Wechsel neu.
  router.push = router.replace = async (path) => {
    if (router.blocked) return { type: 4 }
    await user.fetchUser()
    visited.push(path)
    route.path = path.split('?')[0]
  }
  const user = globals.useCurrentUser()
  const organizationAccess = globals.useOrganizationAccess()
  const names = () => Array.from(user.organizations.value, ({ name }) => name)
  return { clock, states, calls, toasts, server, cookie: jar, route, router, visited, globals, user, names, ...organizationAccess }
}
// `import.meta` gibt es in CommonJS nicht.
function loadClient(path, imports, globals) {
  const ts = require('typescript')
  const source = readFileSync(new URL('../' + path, import.meta.url), 'utf8').replace(/import\.meta\.(dev|server)/g, 'false').replaceAll('import.meta.client', 'true')
  const module = { exports: {} }
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { module, exports: module.exports, require: name => imports[name] ?? {}, ...globals })
  return module.exports
}
async function setupTemporary({ page = () => null, ...options } = {}) {
  const app = setupApp({ organizations: [own, temporary()], ...options })
  await app.user.fetchUser()
  app.user.selectOrganization(a.id)
  let gate
  // Das Layout wird mit der Organisation neu aufgebaut (`featureContextKey`).
  const Gate = { setup() { gate = app.globals.useTemporaryOrganizationGate(); return page } }
  const mounted = mountWithoutDom({ render: () => vue.h(Gate, { key: app.user.activeOrganization.value?.id ?? '' }) })
  await settle()
  return { ...app, mounted, gate: () => gate, expire: async () => { app.clock.now += 1800_000; app.server.organizations = app.server.organizations.filter(({ id }) => id !== a.id); app.tick(); await settle() } }
}

test('only entries without temporary access are memberships', () => {
  assert.deepEqual(Array.from(lib.memberOrganizations([own, temporary(), { ...second, temporaryAccessSeconds: null }, temporary(0)]), ({ id }) => id), ['2', '3'])
})

test('a temporary organization is never the default and never a membership', async () => {
  const app = setupApp({ organizations: [temporary(), own] })
  await app.user.fetchUser()
  assert.equal(app.user.activeOrganization.value.id, '2')
  assert.equal(app.remainingSeconds(a.id), 1800)
  app.clock.now += 1800_000
  // Nach Ablauf fragt das Fenster, obwohl der Eintrag noch in der Liste steht.
  app.server.organizations = [own]
  void app.ensureAccess(a)
  await settle()
  assert.equal(app.pending.value.name, 'Stamm A')

  const without = setupApp({ organizations: [temporary()] })
  await without.user.fetchUser()
  assert.equal(without.user.activeOrganization.value, null)
})

test('the profile keeps naming the own organization, the permissions are those of the temporary one', async () => {
  const { user } = await setupTemporary()
  assert.equal(user.user.value.organization, 'Eigene')
  assert.doesNotMatch(user.user.value.role, /Organisationsadmin/)
  assert.deepEqual(Array.from(user.user.value.organizationPermissions), ['Material.all'])
})

test('a page load keeps a running temporary organization and replaces an expired one', async () => {
  const running = setupApp({ organizations: [own, temporary()], cookie: '1:5' })
  await running.user.fetchUser()
  assert.equal(running.user.activeOrganization.value.id, '5')
  const expired = setupApp({ organizations: [own], cookie: '1:5' })
  await expired.user.fetchUser()
  assert.deepEqual([expired.user.activeOrganization.value.id, expired.cookie.value], ['2', '1:2'])
  const alone = setupApp({ organizations: [], cookie: '1:5' })
  await alone.user.fetchUser()
  assert.deepEqual([alone.user.activeOrganization.value, alone.cookie.value], [null, undefined])
})

test('opening refreshes the account, selects the organization and goes home', async () => {
  const app = setupApp()
  await app.user.fetchUser()
  app.server.organizations = [own, temporary()]
  await app.globals.useOrganizationSwitch().openOrganization(a.id)
  assert.deepEqual([app.user.activeOrganization.value.id, app.visited.at(-1), app.toasts.length], ['5', '/', 0])
  app.server.organizations = [own]
  const gone = setupApp()
  await gone.user.fetchUser()
  await gone.globals.useOrganizationSwitch().openOrganization(a.id)
  assert.deepEqual([gone.user.activeOrganization.value.id, gone.visited.length, gone.toasts.length], ['2', 0, 1])
})

test('every view sees a switch started outside the organization menu', async () => {
  // Die Profilseite ist beim Wechsel nur Zwischenstation und darf dann nicht selbst weiterleiten.
  const app = setupApp({ organizations: [own, temporary()] })
  await app.user.fetchUser()
  const seen = []
  const push = app.router.push
  app.router.push = app.router.replace = async (path) => { seen.push([path, app.user.switchingOrganization.value]); return push(path) }
  await app.globals.useOrganizationSwitch().openOrganization(a.id)
  assert.deepEqual(seen, [['/user', true], ['/', true]])
  assert.equal(app.user.switchingOrganization.value, false)
  assert.equal(Object.keys(app.states).filter(key => /switching/.test(key)).length, 1)
})

test('expiry hides the content, a renewal continues on the same page', async () => {
  const app = await setupTemporary()
  const first = app.gate()
  assert.equal(first.accessible.value, true)
  await app.expire()
  assert.deepEqual([first.accessible.value, app.pending.value?.name], [false, 'Stamm A'])
  // Auch eine Aktualisierung des Kontos tauscht die Seite jetzt nicht aus.
  await app.user.fetchUser()
  assert.equal(app.user.activeOrganization.value.id, '5')
  await app.startAccess(reason, 30)
  await settle()
  assert.deepEqual([first.accessible.value, app.gate() === first, app.visited.length, app.pending.value], [true, true, 0, null])
})

test('an access ended elsewhere is noticed through the account', async () => {
  const app = await setupTemporary()
  const check = app.globals.useTemporaryAccessCheck()
  const before = app.calls.length
  check('/api/organizations/2/actions', 'ACCESS_DENIED')
  check('/api/organizations/5/actions', 'MODULE_DISABLED')
  check('/api/organizations/55/actions', 'ACCESS_DENIED')
  assert.equal(app.calls.length, before)
  // Ein fehlendes Recht allein beendet nichts.
  check('/api/organizations/5/materials/1/logs/2', 'ACCESS_DENIED')
  await settle()
  assert.deepEqual([app.gate().accessible.value, app.pending.value], [true, null])
  app.server.organizations = [own]
  check('/api/organizations/5/actions', 'ACCESS_DENIED')
  await settle()
  assert.deepEqual([app.gate().accessible.value, app.pending.value?.name], [false, 'Stamm A'])
})

test('cancelling a renewal selects the own organization again', async () => {
  const app = await setupTemporary({ organizations: [own, second, temporary()] })
  app.user.selectOrganization('3')
  app.user.selectOrganization(a.id)
  await settle()
  await app.expire()
  app.cancelAccess()
  await settle()
  await settle()
  assert.deepEqual([app.user.activeOrganization.value.id, app.visited.at(-1), app.pending.value, app.gate().accessible.value], ['3', '/', null, true])
  assert.equal(app.cookie.value, '1:3')
  assert.deepEqual(app.names(), ['Eigene', 'Zweite'])
})

test('ending returns to the own organization without a new question', async () => {
  const app = await setupTemporary()
  await app.gate().end()
  await settle()
  assert.deepEqual([app.user.activeOrganization.value.id, app.visited.at(-1), app.pending.value], ['2', '/', null])
  assert.ok(!app.calls.includes('list'))
})

test('without an own organization the way leads to the tool administration', async () => {
  const app = await setupTemporary({ organizations: [temporary()] })
  await app.gate().end()
  await settle()
  assert.deepEqual([app.user.activeOrganization.value, app.visited, app.pending.value, app.cookie.value],
    [null, ['/toolverwaltung?tab=organisationen'], null, undefined])
})

test('a draft that stays keeps the expired organization hidden, and a new start is possible', async () => {
  const app = await setupTemporary()
  await app.expire()
  app.router.blocked = true
  app.cancelAccess()
  await settle()
  assert.deepEqual([app.user.activeOrganization.value.id, app.gate().accessible.value, app.pending.value], ['5', false, null])
  void app.gate().resume()
  await settle()
  await app.startAccess(reason, 30)
  await settle()
  assert.equal(app.gate().accessible.value, true)
})

test('a suspended organization is left instead of asking in a loop', async () => {
  const app = await setupTemporary()
  app.server.active = false
  app.server.organizations = [own]
  app.server.grants = () => [{ organizationId: a.id, remainingSeconds: 900 }]
  await app.user.fetchUser()
  await settle()
  await settle()
  assert.deepEqual([app.user.activeOrganization.value.id, app.pending.value, app.toasts.length], ['2', null, 1])
  assert.ok(app.calls.length < 12)
})

test('without the platform role nothing is kept or asked', async () => {
  const app = await setupTemporary()
  app.server.organizations = [own]
  app.server.platformRoles = []
  await app.user.fetchUser()
  await settle()
  assert.deepEqual([app.user.activeOrganization.value.id, app.pending.value], ['2', null])
})

test('ending asks for the password when its confirmation has run out', async () => {
  const app = await setupTemporary({ password: 0 })
  const { requested, expire, state } = app.globals.usePasswordConfirmation()
  expire()
  const cancelled = app.gate().end()
  await settle()
  assert.deepEqual([requested.value, app.calls.includes('end')], [true, false])
  requested.value = false
  await cancelled
  assert.equal(app.gate().accessible.value, true)
  const confirmed = app.gate().end()
  await settle()
  state.value = { seconds: 600 }
  await confirmed
  assert.deepEqual([requested.value, app.calls.includes('end'), app.user.activeOrganization.value.id], [false, true, '2'])
})

test('a failed grant list keeps what the account reported', async () => {
  const app = await setupTemporary()
  app.server.grants = () => { throw apiError(403, 'PASSWORD_CONFIRMATION_REQUIRED') }
  await app.reloadGrants()
  assert.equal(app.remainingSeconds(a.id), 1800)
})

test('live updates pause without access and reload once it is back', async () => {
  const app = await setupTemporary()
  const sources = []
  class EventSource { constructor(url) { this.url = url; sources.push(this) } close() { this.closed = true } }
  const { useRealtimeEvents } = loadClient('app/composables/useRealtimeEvents.ts', {
    vue, '@/lib/realtimeEvents': { getRealtimeClientId: () => 'x', isValidRealtimeId: id => !!id, realtimeEventsPath: id => id },
  }, { ...app.globals, EventSource, document: { addEventListener() {}, removeEventListener() {} } })
  let reloads = 0
  const scope = vue.effectScope()
  const target = vue.ref({ organizationId: a.id })
  scope.run(() => useRealtimeEvents({ target, onEvent() {}, onReconnect: () => { reloads++ } }))
  assert.deepEqual([sources.length, reloads], [1, 0])
  await app.expire()
  assert.equal(sources[0].closed, true)
  await app.startAccess(reason, 30)
  await settle()
  assert.deepEqual([sources.length, reloads], [2, 1])
  // Echte Mitglieder wechseln wie bisher.
  target.value = { organizationId: '2' }
  await settle()
  assert.deepEqual([sources.length, reloads], [3, 1])
  scope.stop()
})

test('views that need a real membership ignore temporary entries', () => {
  const source = path => readFileSync(new URL(`../app/${path}`, import.meta.url), 'utf8')
  for (const path of ['pages/beitreten.vue', 'components/user-management/UserManagementView.vue', 'composables/useOrganizationAccess.ts'])
    assert.match(source(path), /memberOrganizations\(/, path)
  assert.match(source('components/navigation/NavStammSwitcher.vue'), /Temporärer Zugriff/)
  assert.match(source('layouts/default.vue'), /<TemporaryOrganizationGate>/)
  assert.match(source('pages/toolverwaltung/organisationen/[id].vue'), /Organisation öffnen/)
  assert.match(source('components/administration/OrganizationAccessModal.vue').replace(/\s+/g, ' '),
    /Du bist kein Mitglied von \{\{ pending\.name \}\}\. Mit dem Zugriff kannst du alle Daten dieser Organisation sehen, ändern und löschen\. Er wird protokolliert und den Administratoren dort angezeigt\./)
})

// I1: Abgelehnte Verlängerung mit offenem Entwurf.
async function setupTemporaryDraft(organizations) {
  let question
  const app = await setupTemporary({ organizations, page: () => question ? vue.h(question.Guard, { dirty: true, key: 'draft' }) : null })
  question = loadDraftGuard({ gateModule: app.globals })
  app.mounted.unmount()
  let gate
  const Gate = { setup() { gate = app.globals.useTemporaryOrganizationGate(); return () => gate.organization.value ? vue.h(question.Guard, { dirty: true }) : null } }
  mountWithoutDom({ render: () => vue.h(Gate, { key: app.user.activeOrganization.value?.id ?? '' }) })
  // Wie der Router: Ein Entwurf hält das Verlassen auf.
  const go = app.router.replace
  app.router.push = app.router.replace = async path =>
    app.user.activeOrganization.value?.id === a.id && !question.leaveGuards.every(run => run({ fullPath: path }) === true) ? { type: 4 } : go(path)
  await settle()
  await app.expire()
  return { ...app, question, gate: () => gate }
}

test('declining a renewal with a draft asks once and then selects the own organization', async () => {
  for (const [organizations, active, path] of [[[own, temporary()], '2', '/'], [[temporary()], undefined, '/toolverwaltung?tab=organisationen']]) {
    const app = await setupTemporaryDraft(organizations)
    app.cancelAccess()
    await settle()
    assert.equal(app.question.shown().isOpen(), true)
    app.question.shown().close(true)
    await settle()
    await settle()
    assert.deepEqual([app.user.activeOrganization.value?.id, app.visited.at(-1)], [active, path])
  }
})

test('declining a renewal and keeping the draft offers a new start', async () => {
  const app = await setupTemporaryDraft([own, temporary()])
  app.cancelAccess()
  await settle()
  app.question.shown().close(false)
  await settle()
  assert.deepEqual([app.user.activeOrganization.value.id, app.gate().accessible.value, app.pending.value, app.visited.length], ['5', false, null, 0])
  void app.gate().resume()
  await settle()
  assert.equal(app.pending.value.name, 'Stamm A')
})

// I2: Die Seite, auf der „Organisation öffnen“ liegt, wird während des Wechsels abgebaut.
test('the opened organization is remembered although its page is gone by then', async () => {
  const app = setupApp({ organizations: [own, temporary()], cookie: '1:2' })
  await app.user.fetchUser()
  const page = vue.effectScope(true)
  const { openOrganization } = page.run(() => app.globals.useOrganizationSwitch())
  const go = app.router.replace
  app.router.replace = async (path) => { await go(path); page.stop() }
  await openOrganization(a.id)
  await settle()
  assert.deepEqual([app.user.activeOrganization.value.id, app.cookie.value], ['5', '1:5'])
  const reloaded = setupApp({ organizations: [own, temporary()], cookie: app.cookie.value })
  await reloaded.user.fetchUser()
  assert.equal(reloaded.user.activeOrganization.value.id, '5')
})

// I3: Das echte Zugriffsfenster mit nachgebautem Router.
function mountAccessModal(app) {
  const ts = require('typescript')
  const sfc = require('vue/compiler-sfc')
  const { descriptor } = sfc.parse(readFileSync(new URL('../app/components/administration/OrganizationAccessModal.vue', import.meta.url), 'utf8'))
  const { content } = sfc.compileScript(descriptor, { id: 'modal', inlineTemplate: true })
  const module = { exports: {} }
  const Stub = { render: () => null }
  const fullPath = vue.ref('/actions')
  runInNewContext(ts.transpileModule(content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, {
    module, exports: module.exports,
    require: name => name === 'vue' ? vue : name === '@vueuse/core' ? { useIntervalFn() {} } : name === '@/lib/organizationAccess' ? lib
      : { __esModule: true, default: Stub, Alert: Stub, AlertDescription: Stub, Button: Stub, Label: Stub, Select: Stub, Textarea: Stub, ShieldAlert: Stub },
    ...app.globals, useAdminNotice: () => ({ cleared: vue.ref(true) }),
    useRouter: () => ({ currentRoute: vue.computed(() => ({ fullPath: fullPath.value })) }),
  })
  mountWithoutDom(module.exports.default)
  return fullPath
}

test('an end noticed during a navigation asks on the target page', async () => {
  const app = await setupTemporary()
  const fullPath = mountAccessModal(app)
  app.server.organizations = [own]
  // Die Middleware lädt das Konto, danach wechselt die Adresse.
  await app.user.fetchUser()
  await settle()
  for (const path of ['/actions/1', '/actions/1?tab=planer']) {
    fullPath.value = path
    await settle()
    assert.deepEqual([app.pending.value?.name, app.user.activeOrganization.value.id, app.visited.length], ['Stamm A', '5', 0], path)
  }
  await app.startAccess(reason, 30)
  await settle()
  assert.equal(app.gate().accessible.value, true)
})

test('a question of a page or action still ends with the page', async () => {
  const app = setupApp()
  await app.user.fetchUser()
  const fullPath = mountAccessModal(app)
  const asked = app.ensureAccess(b)
  await settle()
  assert.equal(app.pending.value.name, 'Stamm B')
  fullPath.value = '/actions/1'
  assert.equal(await asked, false)
  // Die Seite einer Organisation nimmt ihre Frage beim Abbau mit.
  const gateModule = app.globals
  let gate
  const page = mountWithoutDom({ setup() { gate = gateModule.useOrganizationAccessGate(vue.ref(null), () => {}); return () => null } })
  const entering = gate.enter(b)
  await settle()
  fullPath.value = '/actions/1?tab=protokoll'
  await settle()
  assert.equal(app.pending.value?.name, 'Stamm B')
  page.unmount()
  assert.equal(await entering, false)
  assert.equal(app.pending.value, null)
})

test('a tab without an organization does not adopt the temporary one of another tab', async () => {
  const app = setupApp({ organizations: [temporary()] })
  await app.user.fetchUser()
  app.cookie.value = '1:5'
  await app.user.fetchUser()
  assert.deepEqual([app.user.activeOrganization.value, app.cookie.value], [null, '1:5'])
})

test('a failed opening guards the draft again', async () => {
  const { gate, question } = await setupDraftPage()
  await gate.withReleasedDrafts(async () => {
    assert.equal(question.leaveGuards[0]({ fullPath: '/liste' }), true)
  })
  assert.equal(question.leaveGuards[0]({ fullPath: '/liste' }), false)
  const page = readFileSync(new URL('../app/pages/toolverwaltung/organisationen/[id].vue', import.meta.url), 'utf8')
  assert.match(page, /withReleasedDrafts\(\(\) => openOrganization\(/)
})

// Die echten `ui`-Komponenten, nur die Bausteine aus reka-ui sind nachgebaut. Diese setzen wie dort
// ein eigenes `display` nach den übergebenen Attributen.
async function renderUi(name, accessible) {
  const ts = require('typescript')
  const sfc = require('vue/compiler-sfc')
  const { renderToString } = require('@vue/server-renderer')
  const [{ cn }, gateModule] = [await import('cn'), load('app/composables/useOrganizationAccessGate.ts', { vue: { ...vue, inject: () => vue.ref(accessible) } })]
  const { descriptor } = sfc.parse(readFileSync(new URL(`../app/components/ui/${name}.vue`, import.meta.url), 'utf8'))
  const { content } = sfc.compileScript(descriptor, { id: name, inlineTemplate: true })
  const handlers = {}
  const Part = { inheritAttrs: false, setup(_, { attrs, slots }) {
    return () => {
      if (/-(content|list)$/.test(attrs['data-slot'] ?? '')) Object.assign(handlers, attrs)
      return vue.h('div', vue.mergeProps(attrs, { style: { display: 'flex' } }), slots.default?.())
    }
  } }
  const reka = new Proxy({}, { get: (_, key) => key === 'useForwardPropsEmits' ? () => vue.computed(() => ({}))
    : /^inject/.test(String(key)) ? () => ({ open: vue.ref(true) }) : Part })
  const module = { exports: {} }
  runInNewContext(ts.transpileModule(content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, { module, exports: module.exports, require: (path) => {
    if (path === 'vue') return vue
    if (path === 'cn') return { cn }
    if (path === 'reka-ui' || path === '@lucide/vue') return reka
    if (path === '@vueuse/core') return { reactiveOmit: () => ({}) }
    if (path.endsWith('useOrganizationAccessGate')) return gateModule
    if (path.endsWith('.vue')) return { __esModule: true, default: Part }
    return { useBackGestureClose() {}, useSheetSwipeToDismiss() {} }
  } })
  const html = await renderToString(vue.createSSRApp(module.exports.default, { class: 'grid' }))
  const shown = [...html.matchAll(/<div[^>]*data-slot="([^"]+)"[^>]*>/g)].map(([tag, slot]) => ({
    slot, classes: tag.match(/class="([^"]*)"/)?.[1].split(' ') ?? [],
  }))
  return { shown, handlers }
}

test('without access no dialog, menu or overlay is displayed', async () => {
  // Nur eine Regel mit `!important` setzt sich gegen das eigene `display` durch.
  const { compile } = await import('@tailwindcss/node')
  const css = (await compile('@import "tailwindcss/utilities";', { base: fileURLToPath(new URL('..', import.meta.url)), onDependency() {} })).build(['hidden!'])
  assert.match(css, /display:\s*none\s*!important/)
  for (const name of ['dialog/DialogContent', 'dialog/DialogOverlay', 'sheet/SheetContent', 'sheet/SheetOverlay', 'drawer/DrawerContent', 'drawer/DrawerOverlay',
    'alert-dialog/AlertDialogContent', 'dropdown-menu/DropdownMenuContent', 'dropdown-menu/DropdownMenuSubContent', 'context-menu/ContextMenuContent',
    'context-menu/ContextMenuSubContent', 'popover/PopoverContent', 'select/SelectContent', 'combobox/ComboboxList', 'tooltip/TooltipContent']) {
    for (const accessible of [true, false]) {
      const parts = (await renderUi(name, accessible)).shown.filter(({ slot }) => /-(content|list|overlay)$/.test(slot))
      assert.ok(parts.length, name)
      for (const { slot, classes } of parts) assert.equal(classes.includes('hidden!'), !accessible, `${name}: ${slot}, ${accessible}`)
    }
  }
})

// Die Leiste hängt am `body`; gerendert wird der Inhalt ihres Teleports.
async function renderSearchBar(accessible) {
  const ts = require('typescript')
  const sfc = require('vue/compiler-sfc')
  const { renderToString } = require('@vue/server-renderer')
  const { cn } = await import('cn')
  const gateModule = load('app/composables/useOrganizationAccessGate.ts', { vue: { ...vue, inject: () => vue.ref(accessible) } })
  const { descriptor } = sfc.parse(readFileSync(new URL('../app/components/common/MobileSearchFilterBar.vue', import.meta.url), 'utf8'))
  const { content } = sfc.compileScript(descriptor, { id: 'bar', inlineTemplate: true })
  const Part = { setup: (_, { slots }) => () => vue.h('div', slots.default?.()) }
  const module = { exports: {} }
  runInNewContext(ts.transpileModule(content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, { module, exports: module.exports, require: (path) => {
    if (path === 'vue') return vue
    if (path === '@/lib/utils') return { cn }
    if (path === '@lucide/vue') return { ListFilter: Part, Search: Part, X: Part }
    if (path.endsWith('.vue')) return { __esModule: true, default: Part }
    if (path.endsWith('useOrganizationAccessGate')) return gateModule
    return { useBackGestureClose() {}, useKeyboardInset: () => vue.ref(0), useMobileBottomNav: () => ({ hidden: vue.ref(false) }) }
  } })
  const context = {}
  const app = vue.createSSRApp(module.exports.default, { collapsible: true, modelValue: 'Geheim' })
  app.component('ClientOnly', { setup: (_, { slots }) => () => slots.default?.() })
  await renderToString(app, context)
  return context.teleports.body.match(/<div[^>]*class="([^"]*)"/)[1].split(' ')
}

test('without access nothing attached to the body by the new mobile pages stays visible', async () => {
  for (const accessible of [true, false]) assert.equal((await renderSearchBar(accessible)).includes('hidden!'), !accessible)
  const page = path => readFileSync(new URL(`../app/pages/${path}/index.vue`, import.meta.url), 'utf8')
  assert.match(page('cookbook'), /v-if="isAnyRecipeModalOpen && accessible"/)
  const stickers = readFileSync(new URL('../app/components/aktionen/ActionStickerModal.vue', import.meta.url), 'utf8')
  for (const shown of ['scrimVisible', 'isFlying && props.action'])
    assert.ok(new RegExp(`v-if="${shown}"\\s+v-show="accessible"`).test(stickers), shown)
  // Ohne sichtbaren Scanner läuft auch keine Kamera.
  assert.match(page('scanner'), /<ScannerCamera v-if="isMobile && accessible"/)
})

test('neither a click outside nor Escape closes a hidden dialog', async () => {
  for (const name of ['dialog/DialogContent', 'sheet/SheetContent', 'drawer/DrawerContent', 'alert-dialog/AlertDialogContent', 'popover/PopoverContent']) {
    for (const accessible of [true, false]) {
      const { handlers } = await renderUi(name, accessible)
      for (const handler of ['onInteractOutside', 'onEscapeKeyDown']) {
        let prevented = false
        handlers[handler]?.({ preventDefault() { prevented = true } })
        assert.equal(prevented, !accessible, `${name}: ${handler}, ${accessible}`)
      }
    }
  }
})

test('a question is not asked once its page is gone', async () => {
  const app = setupApp()
  await app.user.fetchUser()
  let gate
  const page = mountWithoutDom({ setup() { gate = app.globals.useOrganizationAccessGate(vue.ref(null), () => {}); return () => null } })
  const entering = gate.enter(b)
  // Die Liste der Freigaben lädt noch, es gibt also noch keine Frage.
  assert.equal(app.pending.value, null)
  page.unmount()
  await settle()
  assert.equal(app.pending.value, null)
  assert.equal(await entering, false)
})
