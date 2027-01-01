import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const ts = createRequire(import.meta.url)('typescript')
const source = readFileSync(new URL('../app/lib/passwordConfirmation.ts', import.meta.url), 'utf8')
const module = { exports: {} }
runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { module, exports: module.exports, require: () => ({ HOME_ROUTE: '/' }) })
const { requiresPasswordConfirmation, passwordConfirmationTarget } = module.exports

test('only the two administration areas ask for the password', () => {
  for (const path of ['/admin', '/admin/', '/Admin/Roles', '/toolverwaltung', '/toolverwaltung/AuditLog'])
    assert.equal(requiresPasswordConfirmation(path), true, path)
  for (const path of ['/', '/news', '/material', '/administrator', '/user', '/confirm-password'])
    assert.equal(requiresPasswordConfirmation(path), false, path)
})

test('the target after confirmation stays inside the administration areas', () => {
  for (const target of ['/admin', '/admin?tab=rollen', '/toolverwaltung/AuditLog#x'])
    assert.equal(passwordConfirmationTarget(target), target)
  for (const target of [undefined, ['/admin'], '', '//example.org/admin', 'https://example.org/admin',
    '/\\example.org', 'javascript:x()', '/confirm-password', '/actions'])
    assert.equal(passwordConfirmationTarget(target), '/', String(target))
})

test('every administration endpoint requires the confirmation', () => {
  const directory = new URL('../backend/Controllers/', import.meta.url)
  const exempt = []
  for (const file of readdirSync(directory)) {
    const controller = readFileSync(new URL(file, directory), 'utf8')
    const protectedController = /\[RequirePasswordConfirmation\]\r?\npublic sealed class/.test(controller)
    if (/api\/(platform|user-administration)|\/(audit-log|roles|users|account-requests|master-data\/locations)"/.test(controller))
      assert.ok(protectedController, file)
    for (const match of controller.matchAll(/\[HttpGet\("([^"]+)"\)\]\r?\n\s*\[AllowWithoutPasswordConfirmation\]/g))
      exempt.push(match[1])
  }
  assert.deepEqual(exempt.sort(), ['suggestions', '~/api/organizations/{organizationId}/logo'])
})
