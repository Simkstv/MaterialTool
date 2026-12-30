import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'
const ts = createRequire(import.meta.url)('typescript')
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const result = ts.transpileModule(read('../app/services/platformSettingsApi.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true },
  reportDiagnostics: true,
})
assert.equal(result.diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0)
const calls = []
let response = { signupEnabled: true, organizationSignupEnabled: true, signupNotice: '', revision: 1, updatedAt: null }
const module = { exports: {} }
runInNewContext(result.outputText, { module, exports: module.exports,
  $fetch: async (url, options) => { calls.push({ url, options }); return response },
})
const { platformSettingsApi: api, validSignupNotice } = module.exports

test('notice validation rejects non-string, control characters and oversized input', () => {
  assert.equal(validSignupNotice(''), true)
  assert.equal(validSignupNotice('ä'.repeat(500)), true)
  assert.equal(validSignupNotice('a'.repeat(501)), false)
  assert.equal(validSignupNotice('a\nb'), false)
  assert.equal(validSignupNotice(null), false)
})
test('settings API uses exact version and does not retry writes', async () => {
  calls.length = 0
  response = { signupEnabled: false, organizationSignupEnabled: true, signupNotice: 'Hinweis', revision: 2, updatedAt: '2026-12-30T12:00:00Z' }
  assert.equal((await api.get()).revision, 2)
  await api.update({ signupEnabled: false, organizationSignupEnabled: true, signupNotice: ' Hinweis ' }, 1)
  assert.equal(calls[0].url, '/api/platform/settings')
  assert.equal(calls[1].options.method, 'PUT')
  assert.equal(calls[1].options.body.expectedRevision, 1)
  assert.equal(calls[1].options.body.signupNotice, 'Hinweis')
  assert.equal(calls[1].options.body.signupEnabled, false)
  assert.equal(calls[1].options.body.organizationSignupEnabled, true)
  assert.equal(calls[1].options.retry, 0)
  await assert.rejects(api.update({ signupEnabled: true, organizationSignupEnabled: true, signupNotice: '' }, 0))
  await assert.rejects(api.update({ signupEnabled: true, organizationSignupEnabled: true, signupNotice: '' }, 4294967296))
  assert.equal(calls.length, 2)
})
test('public settings return only intended fields and invalid responses fail closed', async () => {
  response = { signupEnabled: false, organizationSignupEnabled: true, signupNotice: 'Wartung', revision: 3, updatedAt: null, extra: 'ignored' }
  const value = await api.registration()
  assert.equal(value.signupEnabled, false)
  assert.equal(value.signupNotice, 'Wartung')
  assert.equal(Object.keys(value).sort().join(','), 'organizationSignupEnabled,signupEnabled,signupNotice')
  assert.equal(calls.at(-1).url, '/api/auth/registration-settings')
  response = { signupEnabled: true, signupNotice: '' }
  await assert.rejects(api.registration())
  response = { signupEnabled: 'false', organizationSignupEnabled: true, signupNotice: '' }
  await assert.rejects(api.registration())
  await assert.rejects(api.get())
})
test('backend source guards: migration, dedicated permissions, version lock, atomic audit and enforcement', () => {
  const r = read('../backend/Repositories/UserRepository.PlatformSettings.cs')
  const a = read('../backend/Repositories/AccountRequestRepository.cs')
  const c = read('../backend/Controllers/PlatformSettingsController.cs')
  const m = read('../backend/sql/migrations/025_platform_settings.sql')
  assert.match(m, /CHECK \(id = 1\)/)
  assert.match(m, /ON DUPLICATE KEY UPDATE id = id/)
  assert.match(r, /Platform\.settings\.view', 'Platform\.all'/)
  assert.match(r, /Platform\.settings\.edit', 'Platform\.all'/)
  assert.match(r, /RequirePlatformSettingsPermission\(c, t, actor, true, ct\)/)
  assert.match(r, /current\.Revision != request\.ExpectedRevision\.Value[\s\S]*?UPDATE platform_settings/)
  assert.match(r, /ReadPlatformSettingsRowAsync\(c, t, true, ct\)/)
  assert.match(r, /INSERT INTO audit_logs[\s\S]*?Platform\.settings\.update[\s\S]*?await t\.CommitAsync/)
  assert.match(r, /signupNoticeChanged = current\.SignupNotice != notice/)
  assert.match(a, /ReadPlatformSettingsRowAsync\(c, t, true, ct\)[\s\S]*?SIGNUP_DISABLED[\s\S]*?INSERT INTO account_requests/)
  assert.match(a, /EXISTS \(SELECT 1 FROM platform_settings WHERE id = 1 AND signup_enabled = 1\)/)
  assert.match(a, /requestsNewOrganization \? settings\.OrganizationSignupEnabled : settings\.SignupEnabled/)
  assert.match(read('../backend/sql/migrations/036_organization_signup_setting.sql'), /SET organization_signup_enabled = signup_enabled\s+WHERE organization_signup_enabled IS NULL/)
  assert.match(c, /\[Authorize\]/)
  assert.match(c, /\[AllowAnonymous\][\s\S]*?GetPublicRegistrationSettingsAsync/)
  assert.match(read('../app/components/auth/SignUpForm.vue'), /platformSettingsApi\.registration/)
})
