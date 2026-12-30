import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('organization read permission is explicit and writes detect stale state', () => {
  const repo = read('backend/Repositories/UserRepository.OrganizationCreation.cs')
  const modules = read('backend/Repositories/UserRepository.OrganizationModules.cs')
  assert.match(repo, /'Organization.view', 'Organization.all'/)
  assert.match(repo, /ORGANIZATION_DETAILS_CONFLICT/)
  assert.match(repo, /ORGANIZATION_STATUS_CONFLICT/)
  assert.match(modules, /ORGANIZATION_MODULES_CONFLICT/)
  assert.match(modules, /KnownModuleFlags = 63;[\s\S]*?current & ~KnownModuleFlags/)
})
test('registration and account review share transactional locks with administration', () => {
  const repo = read('backend/Repositories/AccountRequestRepository.cs')
  assert.match(repo, /SIGNUP_DISABLED[\s\S]*?status = 'active' FOR UPDATE/)
  assert.equal((repo.match(/await LockAccountReviewAdminAsync\(c, t, ct\);/g) || []).length, 2)
  assert.match(repo, /role_key='PlatformAdmin' AND is_system=1 FOR UPDATE/)
})
test('queued live events recheck module state and internal flag is not serialized', () => {
  assert.match(read('backend/services/RealtimeEventBroker.cs'), /JsonIgnore[\s\S]*?RequiredModuleFlag/)
  assert.match(read('backend/Controllers/RealtimeEventsController.cs'), /evt.RequiredModuleFlag is int flag && \(currentMask & flag\) != 0/)
  const app = read('app/app.vue')
  assert.match(app, /organization.details.changed/)
  assert.match(app, /organization.status.changed/)
  assert.match(app, /onDisconnect\(/)
})
test('central ingredients enforce operation-specific rights and optimistic edit conflict', () => {
  const repo = read('backend/Repositories/CookbookRepository.cs')
  assert.match(repo, /RequirePermission\(granted, \["Cookbook.create"\]\)/)
  assert.match(repo, /RequirePermission\(granted, \["Cookbook.edit"\]\)/)
  assert.match(repo, /ExecuteCookbookAsync\(actorId, orgId, \["Cookbook.delete"\]/)
  assert.match(repo, /mode == "learn"\) return previous/)
  assert.match(repo, /previous.Id != expectedId \|\| previous.UpdatedAt != expectedUpdatedAt/)
  assert.match(repo, /WHERE organization_id = @org AND id = @id/)
})
test('existing settings, role protection and audit scope remain present', () => {
  assert.match(read('backend/Repositories/UserRepository.PlatformSettings.cs'), /PLATFORM_SETTINGS_CONFLICT/)
  assert.match(read('backend/Repositories/UserRepository.OrganizationRolePermissions.cs'), /RequireCustomRole/)
  assert.match(read('backend/Repositories/UserRepository.AuditRead.cs'), /@platform = 0 AND a.organization_id = @org/)
  assert.match(read('backend/Repositories/UserRepository.MasterLocations.cs'), /LOCATION_CONFLICT/)
  assert.match(read('app/lib/organizationAdminTabs.ts'), /accessPath: '\/stammdata'/)
})
