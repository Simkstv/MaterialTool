import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')

// Exercise the real access map and composable without starting Nuxt.
function loadTs(relativePath, imports) {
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
  }, { filename: relativePath })
  return module.exports
}

const accessMap = loadTs('../app/lib/accessMap.ts', {
  '@lucide/vue': { Users: {} },
})

function context({ signedIn = true, platformRoles = [], platformPermissions = [], organization = null } = {}) {
  const currentUser = {
    authenticated: { value: signedIn },
    user: { value: { platformRoles, platformPermissions, organizationPermissions: ['Material.all'] } },
    activeOrganization: { value: organization },
  }
  const { usePermissions } = loadTs('../app/composables/usePermissions.ts', {
    '@/composables/useCurrentUser': { useCurrentUser: () => currentUser },
    '@/lib/accessMap': accessMap,
  })
  return { ...usePermissions(), currentUser }
}
const member = (...permissions) => ({ id: '1', roles: ['Mitglied'], permissions })
const admin = (...permissions) => ({ id: '2', roles: ['OrganizationAdmin'], permissions })

const routes = ['/material', '/material/gruppen', '/cookbook', '/cookbook/123/print',
  '/scanner', '/damages', '/actions', '/actions/123', '/tasks', '/news', '/inventur', '/stammdata',
  '/admin', '/admin/UserManagement', '/admin/OrganisationsManagement', '/admin/Roles']

test('unauthenticated accounts cannot access application routes', () => {
  const access = context({ signedIn: false, organization: admin('Material.all') })
  for (const route of ['/user', ...routes]) assert.equal(access.canAccessRoute(route), false, route)
})

test('authenticated accounts without a membership retain profile access', () => {
  const access = context()
  assert.equal(access.canAccessRoute('/user'), true)
  for (const route of routes) assert.equal(access.canAccessRoute(route), false, route)
})

test('exact permissions and first-segment wildcards match backend semantics', () => {
  const access = context({ organization: member('Material.all', 'Damage.edit.own', 'Cookbook.view') })
  assert.equal(access.hasPermission('Material.view'), true)
  assert.equal(access.hasPermission('Material.history'), true)
  assert.equal(access.hasPermission('Damage.edit.own'), true)
  assert.equal(access.hasPermission('Damage.edit'), false)
  assert.equal(access.hasPermission('material.view'), false)
  assert.equal(access.hasPermission('Material.view', 'platform'), false)
  assert.equal(access.canAccessRoute('/Material/Gruppen/'), true)
  assert.equal(access.canAccessRoute('/cookbook'), true)
  assert.equal(access.canAccessRoute('/cookbook/123/print'), false)
})

test('platform wildcard is scoped and does not grant organization permissions', () => {
  const access = context({ platformPermissions: ['Platform.all'] })
  assert.equal(access.hasPermission('Platform.settings.view', 'platform'), true)
  assert.equal(access.hasPermission('Organization.view', 'platform'), false)
  assert.equal(access.canAccessRoute('/toolverwaltung/ToolAdministration'), true)
  assert.equal(access.canAccessRoute('/toolverwaltung/StammAdministration'), false)
  assert.equal(access.canAccessRoute('/material'), false)
})

test('organization admin routes require actual role or global platform admin', () => {
  assert.equal(context({ organization: member('User.all') }).canAccessRoute('/admin/UserManagement'), false)
  assert.equal(context({ organization: admin('User.view') }).canAccessRoute('/admin/UserManagement'), true)
  const access = context({ organization: member(), platformRoles: ['PlatformAdmin'], platformPermissions: ['Platform.users.view'] })
  assert.equal(access.canAccessRoute('/admin/UserManagement'), true)
  assert.equal(access.canAccessRoute('/toolverwaltung/UserAdministration'), true)
  assert.equal(access.canAccessRoute('/material'), false)
})

test('account requests: organization admins see their own page, only the platform sees the global one', () => {
  assert.equal(context({ organization: member('User.all') }).canAccessRoute('/admin/AccountRequests'), false)
  const access = context({ organization: admin('User.all') })
  assert.equal(access.canAccessRoute('/admin/AccountRequests'), true)
  assert.equal(access.canAccessRoute('/toolverwaltung/AccountRequests'), false)
  const platform = context({ platformRoles: ['PlatformAdmin'], platformPermissions: ['Platform.users.view'] })
  assert.equal(platform.canAccessRoute('/toolverwaltung/AccountRequests'), true)
  assert.equal(platform.canAccessRoute('/toolverwaltung/OrganizationRequests'), true)
  assert.equal(access.canAccessRoute('/toolverwaltung/OrganizationRequests'), false)
  // The backend decides by role; reading users is not enough.
  const reader = context({ platformPermissions: ['Platform.users.view', 'Platform.all'] })
  assert.equal(reader.canAccessRoute('/toolverwaltung/UserAdministration'), true)
  assert.equal(reader.canAccessRoute('/toolverwaltung/AccountRequests'), false)
  assert.equal(reader.canAccessRoute('/toolverwaltung/OrganizationRequests'), false)
})

test('scanner and print routes require all necessary permissions', () => {
  assert.equal(context({ organization: member('QRCode.scan') }).canAccessRoute('/scanner'), false)
  const access = context({ organization: member('Material.view', 'QRCode.scan', 'Cookbook.all') })
  assert.equal(access.canAccessRoute('/scanner'), true)
  assert.equal(access.canAccessRoute('/cookbook/abc/print'), true)
})

test('changing membership changes route permissions immediately; stale flattened rights are ignored', () => {
  const access = context({ organization: admin('Material.view', 'Damage.view') })
  assert.equal(access.canAccessRoute('/admin/UserManagement'), true)
  assert.equal(access.canAccessRoute('/damages'), true)
  access.currentUser.activeOrganization.value = member('Cookbook.view')
  assert.equal(access.canAccessRoute('/admin/UserManagement'), false)
  assert.equal(access.canAccessRoute('/damages'), false)
  assert.equal(access.canAccessRoute('/material'), false)
  assert.equal(access.canAccessRoute('/cookbook'), true)
  access.currentUser.activeOrganization.value = null
  assert.equal(access.canAccessRoute('/cookbook'), false)
})

test('action detail requires a membership and unknown protected subroutes fail closed', () => {
  const access = context({ organization: member() })
  assert.equal(access.canAccessRoute('/actions/123'), true)
  assert.equal(access.canAccessRoute('/tasks'), true)
  assert.equal(access.canAccessRoute('/news'), true)
  assert.equal(access.canAccessRoute('/tasks/unknown'), false)
  assert.equal(access.canAccessRoute('/actions/123/unknown'), false)
  assert.equal(access.canAccessRoute('/admin/unknown'), false)
  assert.equal(access.canAccessRoute('/material/unknown'), false)
  assert.equal(access.canAccessRoute('/toolverwaltung/unknown'), false)
  assert.equal(accessMap.isProtectedPath('/admin-other'), false)
})


test('role administration requires an organization system admin or platform admin', () => {
  assert.equal(context({ organization: member('User.all', 'Role.all') }).canAccessRoute('/admin/Roles'), false)
  assert.equal(context({ organization: admin() }).canAccessRoute('/admin/Roles'), true)
  assert.equal(context({ platformPermissions: ['Platform.all'] }).canAccessRoute('/admin/Roles'), false)
  assert.equal(context({ organization: member(), platformRoles: ['PlatformAdmin'] }).canAccessRoute('/admin/Roles'), true)
  const access = context({ organization: admin() })
  access.currentUser.activeOrganization.value = member('Role.all')
  assert.equal(access.canAccessRoute('/admin/Roles'), false)
})

test('audit read rights are independent of administration and tenant scoped', () => {
  assert.equal(context({ organization: member('AuditLog.view') }).canAccessRoute('/admin/AuditLog'), true)
  assert.equal(context({ organization: member('AuditLog.all') }).canAccessRoute('/admin/AuditLog'), true)
  assert.equal(context({ organization: admin('User.all') }).canAccessRoute('/admin/AuditLog'), false)
  assert.equal(context({ organization: member('AuditLog.view') }).canAccessRoute('/toolverwaltung/AuditLog'), false)
  assert.equal(context({ platformPermissions: ['Platform.auditLog.view'] }).canAccessRoute('/toolverwaltung/AuditLog'), true)
  assert.equal(context({ platformPermissions: ['Platform.auditLog.view'] }).canAccessRoute('/toolverwaltung'), true)
  assert.equal(context({ platformPermissions: ['Platform.all'] }).canAccessRoute('/admin/AuditLog'), false)
  assert.equal(context({ signedIn: false, organization: member('AuditLog.all') }).canAccessRoute('/admin/AuditLog'), false)
  const access = context({ organization: member('AuditLog.view') })
  access.currentUser.activeOrganization.value = member('Material.all')
  assert.equal(access.canAccessRoute('/admin/AuditLog'), false)
})

test('global settings route requires platform read permission, not organization settings or edit alone', () => {
  assert.equal(context({ organization: admin('Settings.all') }).canAccessRoute('/toolverwaltung/ToolAdministration'), false)
  assert.equal(context({ platformPermissions: ['Platform.settings.edit'] }).canAccessRoute('/toolverwaltung/ToolAdministration'), false)
  assert.equal(context({ platformPermissions: ['Platform.settings.view'] }).canAccessRoute('/toolverwaltung/ToolAdministration'), true)
  assert.equal(context({ platformPermissions: ['Platform.all'] }).canAccessRoute('/toolverwaltung/ToolAdministration'), true)
  assert.equal(context({ signedIn: false, platformPermissions: ['Platform.all'] }).canAccessRoute('/toolverwaltung/ToolAdministration'), false)
})

test('master data access requires organization permission, never platform permission alone', () => {
  assert.equal(context({ organization: member('MasterData.view') }).canAccessRoute('/stammdata'), true)
  assert.equal(context({ organization: member('MasterData.all') }).canAccessRoute('/stammdata'), true)
  assert.equal(context({ organization: member('MasterData.create') }).canAccessRoute('/stammdata'), false)
  assert.equal(context({ platformPermissions: ['Platform.all'] }).canAccessRoute('/stammdata'), false)
  assert.equal(context({ signedIn: false, organization: admin('MasterData.all') }).canAccessRoute('/stammdata'), false)
})


test('delegated organization readers use platform scope without obtaining admin role', () => {
  const path = '/toolverwaltung/StammAdministration'
  assert.equal(context({ platformPermissions: ['Organization.view'] }).canAccessRoute(path), true)
  assert.equal(context({ platformPermissions: ['Organization.all'] }).canAccessRoute(path), true)
  assert.equal(context({ platformPermissions: ['Organization.edit'] }).canAccessRoute(path), false)
  assert.equal(context({ organization: member('Organization.all') }).canAccessRoute(path), false)
  assert.equal(context({ platformPermissions: ['Organization.view'] }).canAccessRoute('/admin/Roles'), false)
})

test('organization administration opens as soon as one of its tabs is accessible', () => {
  assert.equal(context({ organization: member('MasterData.view') }).canAccessRoute('/admin'), true)
  assert.equal(context({ organization: member('AuditLog.view') }).canAccessRoute('/admin'), true)
  assert.equal(context({ organization: admin() }).canAccessRoute('/admin'), true)
  assert.equal(context({ organization: member(), platformRoles: ['PlatformAdmin'] }).canAccessRoute('/admin'), true)
  assert.equal(context({ organization: member('Material.view', 'User.all') }).canAccessRoute('/admin'), false)
  assert.equal(context({ platformPermissions: ['Platform.all'] }).canAccessRoute('/admin'), false)
})

test('tasks belong to the actions module and have no sidebar entry', () => {
  assert.equal(accessMap.getModulePath('/Tasks/'), '/actions')
  assert.equal(accessMap.getModulePath('/cookbook'), '/cookbook')
  assert.equal(accessMap.accessMap['/tasks'].navigation, undefined)
})

test('sidebar administration consists of the organization page only', () => {
  const paths = Object.entries(accessMap.accessMap)
    .filter(([, entry]) => entry.navigation?.group === 'Verwaltung')
    .map(([path]) => path)
  assert.deepEqual(paths, ['/admin'])
})

test('the Stammesverwaltung needs a selected organization, even for tool admins', () => {
  const access = context({ platformRoles: ['PlatformAdmin'], platformPermissions: ['Platform.all', 'Organization.all'] })
  for (const path of ['/admin', '/admin/UserManagement', '/admin/Roles', '/admin/AccountRequests'])
    assert.equal(access.canAccessRoute(path), false, path)
})

test('other organizations open only in the Tool-Verwaltung', () => {
  const page = '/toolverwaltung/organisationen/12'
  const management = '/toolverwaltung/OrganizationManagement'
  const organizationAdmin = context({ organization: admin('Organization.all', 'User.all') })
  assert.equal(organizationAdmin.canAccessRoute(page), false)
  assert.equal(organizationAdmin.canAccessRoute(management), false)

  const reader = context({ platformPermissions: ['Organization.view'] })
  assert.equal(reader.canAccessRoute(page), true)
  assert.equal(reader.canAccessRoute(management), false)

  const toolAdmin = context({ platformRoles: ['PlatformAdmin'], platformPermissions: ['Organization.view'] })
  assert.equal(toolAdmin.canAccessRoute(page), true)
  assert.equal(toolAdmin.canAccessRoute(management), true)
  assert.equal(toolAdmin.canAccessRoute('/toolverwaltung/organisationen'), false)
  assert.equal(toolAdmin.canAccessRoute(`${page}/unknown`), false)
})

// One row per line of the agreed responsibility table: who may open it, and the guard the backend runs.
const repository = name => readFileSync(new URL(`../backend/Repositories/${name}.cs`, import.meta.url), 'utf8')
const method = (file, name) => {
  const source = repository(file)
  const start = source.search(new RegExp(`(?:public|private)[^\\n]*\\b${name}(?:<T>)?\\(`))
  assert.notEqual(start, -1, name)
  const next = source.slice(start + 1).search(/\n  (?:public|private|internal) /)
  return next === -1 ? source.slice(start) : source.slice(start, start + 1 + next)
}
const platformOnly = /WriteAdmin<[^(]+\(\s*actor(?:Id)?,\s*null,|WriteAdmin\(actor,null,/
const ownOrganization = /WriteAdmin<[^(]+\(\s*actor(?:Id)?,\s*org(?:anizationId)?,|WriteAdmin\(actor,org,/
const responsibilities = [
  { task: 'name, description and logo',
    organization: '/admin/OrganizationDetails', platform: '/toolverwaltung/OrganizationManagement',
    guards: [['UserRepository.OrganizationCreation', 'UpdateOrganizationDetailsAsync', /actorId, platform \? null : organizationId/],
      ['UserRepository.OrganizationCreation', 'UpdateOrganizationDetailsAsync', /!platform && slug != previous\.Slug\) throw Denied/],
      ['UserRepository.OrganizationLogo', 'UpdateOrganizationLogoAsync', /actorId, platform \? null : organizationId/]] },
  { task: 'modules, suspending and archiving',
    platform: '/toolverwaltung/OrganizationManagement',
    guards: [['UserRepository.OrganizationModules', 'UpdateOrganizationModulesAsync', platformOnly],
      ['UserRepository.OrganizationCreation', 'UpdateOrganizationStatusAsync', platformOnly]] },
  { task: 'members and their roles',
    organization: '/admin/UserManagement', platform: '/toolverwaltung/OrganizationManagement',
    guards: [['UserRepository.OrganizationRoles', 'SetMemberRolesAsync', ownOrganization],
      ['UserRepository.Management', 'RemoveOrganizationMemberAsync', ownOrganization]] },
  { task: 'role definitions, for tool admins only in their own organization',
    organization: '/admin/Roles',
    guards: [['OrganizationRoles', 'CreateOrganizationRoleAsync'], ['OrganizationRoles', 'RenameOrganizationRoleAsync'],
      ['OrganizationRoles', 'DeleteOrganizationRoleAsync'],
      ['OrganizationRolePermissions', 'UpdateOrganizationRolePermissionsAsync']]
      .map(([file, name]) => [`UserRepository.${file}`, name, /await RequireRoleDefinitionScope\(/]) },
  { task: 'account requests',
    organization: '/admin/AccountRequests', platform: '/toolverwaltung/AccountRequests',
    guards: [['AccountRequestRepository', 'ListForOrganizationAsync', /RequireOrgScopeAsync/],
      ['AccountRequestRepository', 'ListForPlatformAsync', /IsPlatformAdminAsync[\s\S]*throw Denied/]] },
  { task: 'requests for new organizations',
    platform: '/toolverwaltung/OrganizationRequests',
    guards: [['AccountRequestRepository', 'ApproveNewOrganizationAsync', /IsPlatformAdminAsync[\s\S]*throw Denied/],
      ['AccountRequestRepository', 'DeleteNewOrganizationRequestAsync', /IsPlatformAdminAsync[\s\S]*throw Denied/]] },
  { task: 'locking and deleting accounts, naming tool admins',
    platform: '/toolverwaltung/UserAdministration',
    guards: ['SetGlobalStatusAsync', 'SetGlobalAdminAsync', 'DeleteGlobalUserAsync']
      .map(name => ['UserRepository.Management', name, platformOnly]) },
  { task: 'audit log',
    organization: '/admin/AuditLog', platform: '/toolverwaltung/AuditLog',
    guards: [['UserRepository.AuditRead', 'ReadAuditAsync', /p\.organization_id = @org AND p\.permission_key IN \('AuditLog\.view'/]] },
]
for (const { task, organization, platform, guards } of responsibilities) {
  test(`responsibility: ${task}`, () => {
    const organizationAdmin = context({ organization: admin('AuditLog.all', 'User.all', 'Organization.all') })
    const toolAdmin = context({ platformRoles: ['PlatformAdmin'], platformPermissions: ['Platform.all', 'Organization.all'] })
    const leader = context({ organization: member('Cookbook.all', 'Material.all') })
    if (organization) {
      assert.equal(accessMap.getAccessRule(organization).scope, 'organization')
      assert.equal(organizationAdmin.canAccessRoute(organization), true)
      assert.equal(leader.canAccessRoute(organization), false)
      // Without a membership the tool admin has no own organization to manage here.
      assert.equal(toolAdmin.canAccessRoute(organization), false)
    }
    if (platform) {
      assert.equal(toolAdmin.canAccessRoute(platform), true)
      assert.equal(organizationAdmin.canAccessRoute(platform), false)
      assert.equal(leader.canAccessRoute(platform), false)
    }
    for (const [file, name, guard] of guards) assert.match(method(file, name), guard, name)
  })
}

test('the access history stays closed for temporary access', () => {
  const route = '/admin/AccessHistory'
  assert.equal(context({ organization: admin() }).canAccessRoute(route), true)
  assert.equal(context({ organization: { ...admin(), temporaryAccessSeconds: null } }).canAccessRoute(route), true)
  const access = context({ platformRoles: ['PlatformAdmin'], organization: { ...admin('Material.all'), temporaryAccessSeconds: 60 } })
  assert.equal(access.canAccessRoute(route), false)
  for (const open of ['/admin/UserManagement', '/material', '/actions']) assert.equal(access.canAccessRoute(open), true, open)
})
