import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')

function loadTs(relativePath, imports, globals = {}) {
  const source = readFileSync(new URL(relativePath, import.meta.url), 'utf8')
  const { outputText, diagnostics } = ts.transpileModule(source, {
    fileName: relativePath,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true },
    reportDiagnostics: true,
  })
  assert.equal(diagnostics?.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0)
  const module = { exports: {} }
  runInNewContext(outputText, {
    module, exports: module.exports,
    require: name => {
      if (!Object.hasOwn(imports, name)) throw new Error(`Unexpected import: ${name}`)
      return imports[name]
    },
    ...globals,
  }, { filename: relativePath })
  return module.exports
}

const catalog = loadTs('../app/lib/organizationModules.ts', {
  '@lucide/vue': { Tent: {}, CookingPot: {}, Package: {}, Layers: {}, ScanLine: {}, TriangleAlert: {}, ListTodo: {}, Database: {} },
})

function setup(initial) {
  const activeOrganization = { value: initial }
  const { useOrganizationModules } = loadTs('../app/composables/useOrganizationModules.ts', {
    vue: { computed: getter => ({ get value() { return getter() } }) },
    '@/composables/useCurrentUser': { useCurrentUser: () => ({ activeOrganization }) },
    '@/lib/organizationModules': catalog,
  })
  return { activeOrganization, ...useOrganizationModules() }
}

test('all six catalog settings are required, with boolean values', () => {
  const settings = catalog.createModuleSettings(true)
  assert.equal(Object.keys(settings).length, 6)
  assert.equal(catalog.isModuleSettings(settings), true)
  assert.equal(catalog.isModuleSettings({ ...settings, scanner: 'true' }), false)
  assert.equal(catalog.isModuleSettings({ ...settings, extra: true }), false)
  const { actions, ...incomplete } = settings
  assert.equal(catalog.isModuleSettings(incomplete), false)
  assert.equal(catalog.isModuleSettings(null), false)
})

test('dynamic feature routes map to their module, with path-boundary matching', () => {
  assert.equal(catalog.getModuleForPath('/actions/123'), 'actions')
  assert.equal(catalog.getModuleForPath('/cookbook/123/print'), 'cookbook')
  assert.equal(catalog.getModuleForPath('/Material/Gruppen/'), 'materialGroups')
  assert.equal(catalog.getModuleForPath('/material'), 'material')
  assert.equal(catalog.getModuleForPath('/material-other'), undefined)
  assert.equal(catalog.getModuleForPath('/user'), undefined)
})

test('no membership or invalid settings fail closed for feature modules', () => {
  const access = setup(null)
  for (const { key, url } of catalog.organizationModules) {
    assert.equal(access.isModuleEnabled(key), false)
    assert.equal(access.isNavigationEnabled(url), false)
  }
  access.activeOrganization.value = { id: '1', modules: { material: true } }
  assert.equal(access.isModuleEnabled('material'), false)
  assert.equal(access.isNavigationEnabled('/user'), true)
  assert.equal(access.isNavigationEnabled('/toolverwaltung'), true)
})

test('changing organization immediately changes module visibility', () => {
  const a = { id: '1', modules: { ...catalog.createModuleSettings(true), cookbook: false } }
  const b = { id: '2', modules: { ...catalog.createModuleSettings(false), cookbook: true } }
  const access = setup(a)
  assert.equal(access.activeModuleCount.value, 5)
  assert.equal(access.isNavigationEnabled('/cookbook/abc/print'), false)
  assert.equal(access.isNavigationEnabled('/material'), true)
  access.activeOrganization.value = b
  assert.equal(access.activeModuleCount.value, 1)
  assert.equal(access.isNavigationEnabled('/cookbook/abc/print'), true)
  assert.equal(access.isNavigationEnabled('/material'), false)
  access.activeOrganization.value = null
  assert.equal(access.activeModuleCount.value, 0)
})

test('material list and material groups remain independently configurable', () => {
  const access = setup({ id: '1', modules: { ...catalog.createModuleSettings(true), material: false } })
  assert.equal(access.isNavigationEnabled('/material'), false)
  assert.equal(access.isNavigationEnabled('/material/gruppen'), true)
  access.activeOrganization.value.modules = { ...catalog.createModuleSettings(true), materialGroups: false }
  assert.equal(access.isNavigationEnabled('/material'), true)
  assert.equal(access.isNavigationEnabled('/material/gruppen'), false)
})

const homePath = loadTs('../app/lib/homePath.ts', { '@/lib/organizationModules': catalog })
const passwordConfirmation = loadTs('../app/lib/passwordConfirmation.ts', { '@/lib/homePath': homePath })

function middleware({ signedIn = true, permission = true, moduleEnabled = true, confirmed = false, frontendOnly = false, pendingJoin = null } = {}) {
  return loadTs('../app/middleware/access.global.ts', {
    '@/lib/administrationTabs': { platformOrganizationPath: id => `/toolverwaltung/organisationen/${id}` },
    '@/lib/accessMap': { isProtectedPath: path => /^\/(cookbook|tasks)/.test(path), getModulePath: path => path === '/tasks' ? '/actions' : path },
    '@/lib/homePath': homePath,
    '@/lib/passwordConfirmation': passwordConfirmation,
    '@/lib/actionJoinLink': { ACTION_JOIN_PATH: '/beitreten', readPendingActionJoin: () => pendingJoin },
  }, {
    defineNuxtRouteMiddleware: callback => callback,
    useCurrentUser: () => ({ fetchUser: async () => signedIn, frontendOnly }),
    usePermissions: () => ({ canAccessRoute: path => typeof permission === 'function' ? permission(path) : permission }),
    useOrganizationModules: () => ({ isNavigationEnabled: path => typeof moduleEnabled === 'function' ? moduleEnabled(path) : moduleEnabled }),
    usePasswordConfirmationState: () => ({ value: { seconds: confirmed ? 60 : 0 } }),
    navigateTo: path => path,
    createError: data => Object.assign(new Error(data.statusMessage), data),
  }).default
}

test('direct route access requires both permission and an enabled module', async () => {
  const to = { path: '/cookbook/123/print' }
  await assert.rejects(middleware({ moduleEnabled: false })(to), { statusCode: 403 })
  await assert.rejects(middleware({ permission: false })(to), { statusCode: 403 })
  assert.equal(await middleware()(to), undefined)
  assert.equal(await middleware({ signedIn: false })(to), '/auth/login')
  assert.equal(await middleware({ moduleEnabled: false })({ path: '/user' }), undefined)
  await assert.rejects(middleware({ moduleEnabled: path => path !== '/actions' })({ path: '/tasks' }), { statusCode: 403 })
  assert.equal(await middleware({ moduleEnabled: path => path === '/actions' })({ path: '/tasks' }), undefined)
})

test('an opened join link survives the login', async () => {
  const home = { path: '/' }
  const login = { path: '/auth/login' }
  assert.equal(await middleware({ signedIn: false })({ path: '/beitreten' }, login), undefined)
  assert.equal(await middleware({ pendingJoin: {} })(home, login), '/beitreten')
  assert.equal(await middleware({ pendingJoin: {} })(home, { path: '/auth/2fa' }), '/beitreten')
  assert.equal(await middleware({ pendingJoin: {} })(home, { path: '/actions' }), '/actions')
  assert.equal(await middleware()(home, login), '/actions')
})

test('home and old dashboard links lead to an accessible page without a loop', async () => {
  const from = { path: '/' }
  const accounts = [
    [{}, '/actions'],
    [{ moduleEnabled: path => path !== '/actions' }, '/cookbook'],
    [{ permission: path => path === '/user' }, '/user'],
  ]
  for (const [options, expected] of accounts) {
    for (const path of ['/', '/dashboard', '/dashboard/']) assert.equal(await middleware(options)({ path }, from), expected, path)
    assert.equal(await middleware(options)({ path: expected }, from), undefined)
  }
  assert.equal(await middleware()({ path: '/auth/login' }, from), '/')
  for (const path of ['/', '/dashboard']) assert.equal(await middleware({ signedIn: false })({ path }, from), '/auth/login')
})

test('administration opens only after the password was confirmed', async () => {
  const admin = { path: '/admin', fullPath: '/admin?tab=rollen', query: { tab: 'rollen' } }
  const page = { path: '/confirm-password', query: { weiter: admin.fullPath } }
  const redirect = await middleware()(admin)
  assert.equal(redirect.path, page.path)
  assert.equal(redirect.query.weiter, admin.fullPath)
  assert.equal(await middleware({ confirmed: true })(admin), undefined)
  assert.equal(await middleware({ frontendOnly: true })(admin), undefined)
  assert.equal(await middleware()(page), undefined)
  assert.equal(await middleware({ confirmed: true })(page), admin.fullPath)
  await assert.rejects(middleware({ moduleEnabled: false, confirmed: true })({ path: '/cookbook/1/print' }), { statusCode: 403 })
})

test('the earlier address of a foreign organization leads to the Tool-Verwaltung, for tool admins only', async () => {
  const to = { path: '/admin', fullPath: '/admin?tab=mitglieder&organizationId=7', query: { tab: 'mitglieder', organizationId: '7' } }
  const page = '/toolverwaltung/organisationen/7'
  assert.equal(await middleware({ confirmed: true })(to), `${page}?tab=mitglieder`)
  assert.equal(await middleware({ confirmed: true, permission: path => path !== page })(to), undefined)
})

test('frontend module catalog matches persisted server flags', () => {
  const policy = readFileSync(new URL('../backend/DTOs/Organization/OrganizationModulePolicy.cs', import.meta.url), 'utf8')
  const keys = [...policy.matchAll(/\["([a-zA-Z]+)"\]\s*=/g)].map(match => match[1]).sort()
  assert.deepEqual(keys, Array.from(catalog.organizationModules, item => item.key).sort())
})
