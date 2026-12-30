import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const ts = createRequire(import.meta.url)('typescript')
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
function load(path, globals = {}) {
  const result = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true },
    reportDiagnostics: true,
  })
  assert.equal(result.diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0)
  const module = { exports: {} }
  runInNewContext(result.outputText, { module, exports: module.exports, ...globals })
  return module.exports
}
const { groupRolePermissions, coveredByWildcard, samePermissionKeys } = load('../app/lib/rolePermissions.ts')
const calls = []
const { organizationRoleApi } = load('../app/services/organizationRoleApi.ts', {
  require: () => ({ realtimeClientHeaders: () => ({ 'X-Client-Id': 'test' }) }),
  $fetch: async (url, options) => { calls.push({ url, options }); return [] },
})

test('groups are dynamic, ordered and preserve all catalog entries', () => {
  const entries = [
    { key: 'Material.view', root: 'Material', description: 'Ansehen', assigned: false },
    { key: 'Material.all', root: 'Material', description: 'Alle', assigned: true },
    { key: 'Future.view', root: 'Future', description: 'Ansehen', assigned: false },
  ]
  const groups = groupRolePermissions(entries)
  assert.equal(groups.length, 2)
  assert.equal(groups.find(g => g.root === 'Material').entries[0].key, 'Material.all')
  assert.equal(groups.find(g => g.root === 'Future').label, 'Future')
  assert.equal(groups.reduce((sum, g) => sum + g.entries.length, 0), entries.length)
})
test('wildcards use the first segment without crossing groups or matching case-insensitively', () => {
  assert.equal(coveredByWildcard('Damage.edit.own', ['Damage.all']), true)
  assert.equal(coveredByWildcard('Damage.all', ['Damage.all']), false)
  assert.equal(coveredByWildcard('Damage.edit.own', ['Damage.edit.all']), false)
  assert.equal(coveredByWildcard('Material.edit', ['Damage.all']), false)
  assert.equal(coveredByWildcard('Material.edit', ['material.all']), false)
})
test('permission snapshots compare unordered unique sets', () => {
  assert.equal(samePermissionKeys(['a','b'], ['b','a']), true)
  assert.equal(samePermissionKeys(['a','b'], ['a','a']), false)
  assert.equal(samePermissionKeys(['a','a'], ['a','b']), false)
  assert.equal(samePermissionKeys([], []), true)
  assert.equal(samePermissionKeys(['a'], []), false)
})
test('permissions API preserves bigint IDs and sends an explicit desired and expected set', async () => {
  const org = '18446744073709551614', role = '18446744073709551613'
  const root = '/api/organizations/' + org + '/roles/' + role + '/permissions'
  await organizationRoleApi.permissions(org, role)
  await organizationRoleApi.updatePermissions(org, role, [], ['Material.view'])
  assert.deepEqual(calls.map(c => c.url), [root, root])
  assert.equal(calls[0].options.cache, 'no-store')
  assert.equal(calls[1].options.method, 'PUT')
  assert.equal(calls[1].options.body.permissionKeys.length, 0)
  assert.equal(calls[1].options.body.expectedPermissionKeys[0], 'Material.view')
  assert.equal(calls[1].options.retry, 0)
})
test('backend source guards enforce tenant, catalog, protected roles, conflict and transactional audit', () => {
  const repo = read('../backend/Repositories/UserRepository.OrganizationRolePermissions.cs')
  const roles = read('../backend/Repositories/UserRepository.OrganizationRoles.cs')
  const controller = read('../backend/Controllers/OrganizationRoleController.cs')
  assert.match(repo, /WriteAdmin<bool>\(actorId, org/)
  assert.match(repo, /await RequireCustomRole\(c, t, org, roleId, ct\)/)
  assert.match(roles, /role\.IsSystem \|\| !role\.RoleKey\.StartsWith\("custom-", StringComparison\.Ordinal\)/)
  assert.match(repo, /r\.organization_id = @org/)
  assert.match(repo, /p\.scope = 'Organization'/)
  assert.match(repo, /!allowed\.Contains\(key\) \|\| !result\.Add\(key\)/)
  assert.match(repo, /keys is null \|\| keys\.Length > 512/)
  assert.match(repo, /!current\.SetEquals\(expected\)[\s\S]*?ROLE_PERMISSION_CONFLICT[\s\S]*?DELETE rp/)
  assert.match(repo, /if \(current\.SetEquals\(desired\)\) return false/)
  assert.match(repo, /JsonSerializer\.Serialize\(new \{ added, removed \}\)/)
  assert.match(repo, /Role\.permissions\.update/)
  assert.match(controller, /\[Authorize\]/)
  assert.match(controller, /if \(changed\)[\s\S]*?realtimeBroker\.Publish\("role\.permissions\.changed"/)
  assert.match(read('../app/lib/realtimeEvents.ts'), /'role\.permissions\.changed'/)
  assert.match(read('../app/app.vue'), /event\.type === 'role\.permissions\.changed'/)
})
