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
  assert.equal(catalog.getModuleForPath('/dashboard'), undefined)
})

test('no membership or invalid settings fail closed for feature modules', () => {
  const access = setup(null)
  for (const { key, url } of catalog.organizationModules) {
    assert.equal(access.isModuleEnabled(key), false)
    assert.equal(access.isNavigationEnabled(url), false)
  }
  access.activeOrganization.value = { id: '1', modules: { material: true } }
  assert.equal(access.isModuleEnabled('material'), false)
  assert.equal(access.isNavigationEnabled('/dashboard'), true)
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

function middleware({ signedIn = true, permission = true, moduleEnabled = true } = {}) {
  return loadTs('../app/middleware/access.global.ts', {
    '@/lib/accessMap': { isProtectedPath: path => path.startsWith('/cookbook') },
  }, {
    defineNuxtRouteMiddleware: callback => callback,
    useCurrentUser: () => ({ fetchUser: async () => signedIn }),
    usePermissions: () => ({ canAccessRoute: () => permission }),
    useOrganizationModules: () => ({ isNavigationEnabled: () => moduleEnabled }),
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
  assert.equal(await middleware({ moduleEnabled: false })({ path: '/dashboard' }), undefined)
})

test('frontend module catalog matches persisted server flags', () => {
  const policy = readFileSync(new URL('../backend/DTOs/Organization/OrganizationModulePolicy.cs', import.meta.url), 'utf8')
  const keys = [...policy.matchAll(/\["([a-zA-Z]+)"\]\s*=/g)].map(match => match[1]).sort()
  assert.deepEqual(keys, Array.from(catalog.organizationModules, item => item.key).sort())
})

test('platform locks are enforced separately from the organization choice', () => {
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
  const repo = read('../backend/Repositories/UserRepository.OrganizationModules.cs')
  // Nur Plattformadministratoren (Scope null) ändern Sperren, Organisationsadministratoren nur ihre Auswahl.
  assert.match(repo, /UpdateReleasedModulesAsync\([\s\S]*?WriteAdmin\(actorId, null,/)
  assert.match(repo, /UpdateOrganizationModulesAsync\([\s\S]*?WriteAdmin\(actorId, organizationId,[\s\S]*?MODULE_LOCKED/)
  assert.match(repo, /"@effective", masks\.Locked \| masks\.OrganizationDisabled/)
  assert.match(read('../backend/sql/migrations/034_organization_module_locks.sql'),
    /SET locked_modules = disabled_modules\s+WHERE disabled_modules <> 0 AND locked_modules = 0 AND organization_disabled_modules = 0/)
})
