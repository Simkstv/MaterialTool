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
  // Only custom roles can be changed, every role of the organization can be assigned.
  for (const [method, check] of [
    ['RenameOrganizationRoleAsync', 'RequireCustomRole'], ['DeleteOrganizationRoleAsync', 'RequireCustomRole'],
    ['ListOrganizationRoleMembersAsync', 'RequireRole'], ['SetOrganizationRoleMemberAsync', 'RequireRole'],
    ['SetMemberRolesAsync', 'RequireRole'],
  ]) {
    const section = repo.slice(repo.indexOf(method)).split(/\n  (?:public|private) /)[0]
    assert.match(section, /WriteAdmin</, method)
    assert.ok(section.includes(`${check}(c, t, org, roleId, ct)`), method)
  }
  for (const method of ['SetOrganizationRoleMemberAsync', 'SetMemberRolesAsync']) {
    const section = repo.slice(repo.indexOf(method)).split(/\n  (?:public|private) /)[0]
    assert.match(section, /FindAdminUser\(c, t, org, memberId, ct\)[\s\S]*EnsureMemberHasRole/, method)
  }
  assert.match(repo, /if \(role\.IsSystem\)[\s\S]*?if \(!assigned\) await ProtectOrgAdmin/)
  assert.match(repo, /ROLE_IN_USE[\s\S]*?DELETE FROM roles WHERE organization_id = @org AND id = @role/)
  assert.match(repo, /assigned && \(!member\.IsActive \|\| member\.MembershipStatus != "active"\)/)
  assert.match(repo, /== assigned\) return false/)
  assert.match(repo, /Role\.assign.*Role\.revoke/)
  assert.match(controller, /!request\.Assigned\.HasValue/)
  assert.match(controller, /\[Authorize\]/)
})

test('migration 044 leaves four standard roles and keeps everyone who held a removed one', () => {
  const sql = read('../backend/sql/migrations/044_organization_roles.sql')
  assert.match(sql, /^SET NAMES utf8mb4;/)
  const grant = sql.indexOf('INSERT IGNORE INTO organization_member_roles')
  const log = sql.indexOf("'Role.migrate'")
  const remove = sql.indexOf('DELETE r FROM roles')
  assert.ok(grant > 0 && grant < log && log < remove)
  // New members get this key in the backend, so only the display name changes.
  assert.match(sql, /UPDATE roles SET name = 'Leiter' WHERE role_key = 'Mitglied'/)
  assert.doesNotMatch(sql, /SET role_key/)
  assert.match(read('../backend/Repositories/UserRepository.Management.cs'), /SetOrgRole\(c,t,org,id,"Mitglied",true,ct\)/)
})

test('organization admins save their own details without the slug or foreign organizations', () => {
  const controller = read('../backend/Controllers/OrganizationController.cs')
  assert.match(controller, /\[RequirePasswordConfirmation\]/)
  assert.match(controller, /HttpPut\("~\/api\/organizations\/\{organizationId\}\/details"\)[\s\S]*?platform: false/)
  assert.match(controller, /HttpPut\("~\/api\/organizations\/\{organizationId\}\/logo"\)[\s\S]*?platform: false/)
  const details = read('../backend/Repositories/UserRepository.OrganizationCreation.cs')
  assert.match(details, /WriteAdmin<CreatedOrganizationDto>\(actorId, platform \? null : organizationId/)
  assert.match(details, /if \(!platform && slug != previous\.Slug\) throw Denied\(\)/)
  assert.match(read('../backend/Repositories/UserRepository.OrganizationLogo.cs'), /WriteAdmin<string>\(actorId, platform \? null : organizationId/)
})

test('migration 045 lets everyone except Leser create recipes and correct their own', () => {
  const sql = read('../backend/sql/migrations/045_recipe_rights.sql')
  assert.equal(sql.match(/IN \('Cookbook\.create', 'Cookbook\.edit'\)/g).length, 2)
  assert.equal(sql.match(/role_key IN \('Materialwart', 'Mitglied'\)/g).length, 2)
})
