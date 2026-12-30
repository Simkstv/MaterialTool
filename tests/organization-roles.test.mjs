import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const ts = createRequire(import.meta.url)('typescript')
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const source = read('../app/services/organizationRoleApi.ts')
const { outputText, diagnostics } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true },
  reportDiagnostics: true,
})
assert.equal(diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0)
const calls = []
const module = { exports: {} }
runInNewContext(outputText, {
  module, exports: module.exports,
  require: name => {
    assert.equal(name, '@/lib/realtimeEvents')
    return { realtimeClientHeaders: () => ({ 'X-Client-Id': 'test-client' }) }
  },
  $fetch: async (url, options) => { calls.push({ url, options }); return {} },
})
const { isCustomOrganizationRole, organizationRoleApi: api } = module.exports

test('only individual non-system roles can be managed', () => {
  for (const roleKey of ['OrganizationAdmin', 'Mitglied', 'Materialwart', 'Gruppenleitung', 'Leser'])
    assert.equal(isCustomOrganizationRole({ roleKey, isSystem: false }), false)
  assert.equal(isCustomOrganizationRole({ roleKey: 'custom-123', isSystem: true }), false)
  assert.equal(isCustomOrganizationRole({ roleKey: 'custom-123', isSystem: false }), true)
})

test('role API uses organization and role scoped paths and explicit assignment state', async () => {
  calls.length = 0
  const org = '18446744073709551614', role = '18446744073709551613', member = '18446744073709551612'
  const root = '/api/organizations/' + org + '/roles/' + role
  await api.rename(org, role, 'Neu', 'Alt')
  await api.remove(org, role)
  await api.members(org, role, 'Test', member)
  await api.setMember(org, role, member, true)
  await api.setMember(org, role, member, false)
  assert.deepEqual(calls.map(c => c.url), [root, root, root + '/members', root + '/members/' + member, root + '/members/' + member])
  assert.equal(calls[0].options.method, 'PUT')
  assert.equal(calls[0].options.body.expectedName, 'Alt')
  assert.equal(calls[1].options.method, 'DELETE')
  assert.equal(calls[2].options.query.afterId, member)
  assert.equal(calls[3].options.body.assigned, true)
  assert.equal(calls[4].options.body.assigned, false)
  assert.ok(calls.every(c => c.options.retry === 0))
})

test('backend source guard: shared transaction, exact tenant, protected roles, deletion guard and audit', () => {
  const repo = read('../backend/Repositories/UserRepository.OrganizationRoles.cs')
  const management = read('../backend/Repositories/UserRepository.Management.cs')
  const controller = read('../backend/Controllers/OrganizationRoleController.cs')
  assert.match(management, /FOR UPDATE;[\s\S]*?RequireScope\(c,t,actor,org,true,ct\)/)
  assert.match(repo, /WHERE organization_id = @org AND id = @role FOR UPDATE/)
  assert.match(repo, /role\.IsSystem \|\| !role\.RoleKey\.StartsWith\("custom-", StringComparison\.Ordinal\)/)
  for (const method of ['RenameOrganizationRoleAsync', 'DeleteOrganizationRoleAsync', 'ListOrganizationRoleMembersAsync', 'SetOrganizationRoleMemberAsync']) {
    const section = repo.slice(repo.indexOf(method)).split(/\n  public Task</)[0]
    assert.match(section, /WriteAdmin</)
    assert.match(section, /RequireCustomRole\(c, t, org, roleId, ct\)/)
  }
  assert.match(repo, /ROLE_IN_USE[\s\S]*?DELETE FROM roles WHERE organization_id = @org AND id = @role/)
  assert.match(repo, /m\.organization_id = @org AND m\.user_id = @member[\s\S]*?m\.status = 'active'/)
  assert.match(repo, /if \(exists == assigned\) return false/)
  assert.match(repo, /Role\.assign.*Role\.revoke/)
  assert.match(controller, /!request\.Assigned\.HasValue/)
  assert.match(controller, /\[Authorize\]/)
})
