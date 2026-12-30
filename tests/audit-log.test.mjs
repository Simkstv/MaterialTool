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
const format = load('../app/lib/format.ts')
const { auditDateRangeValid, formatAuditTime } = load('../app/lib/auditLog.ts', { require: () => format })
const calls = []
const { auditLogApi } = load('../app/services/auditLogApi.ts', {
  $fetch: async (url, options) => { calls.push({ url, options }); return {} },
})
test('date bounds use actual calendar dates including leap years and DST days', () => {
  for (const [a,b] of [['',''],['2024-02-29','2024-02-29'],['2026-03-29','2026-03-30']])
    assert.equal(auditDateRangeValid(a,b), true)
  for (const [a,b] of [['2026-02-29',''],['2026-02-30',''],['2026-12-31','2026-01-01'],['2026-1-01','']])
    assert.equal(auditDateRangeValid(a,b), false)
  assert.match(formatAuditTime('2026-12-30T11:25:45.621149'), /11:25:45/)
})
test('API separates platform and tenant routes and keeps unsigned bigint IDs as strings', async () => {
  const id = '18446744073709551614'
  const org = { platform: false, organizationId: id }
  const filters = { search: 'Name', action: 'Role.update', from: '2026-01-01', to: '2026-12-31' }
  await auditLogApi.list(org, filters, id)
  await auditLogApi.filters(org)
  await auditLogApi.detail(org, id)
  await auditLogApi.list({ platform: true, organizationId: id }, filters)
  await auditLogApi.detail({ platform: true }, id)
  assert.equal(calls[0].url, '/api/organizations/' + id + '/audit-log')
  assert.equal(calls[0].options.query.beforeId, id)
  assert.equal(calls[0].options.query.to, filters.to)
  assert.equal(calls[0].options.query.organizationId, undefined)
  assert.equal(calls[1].url, calls[0].url + '/filters')
  assert.equal(calls[2].url, calls[0].url + '/' + id)
  assert.equal(calls[3].url, '/api/platform/audit-log')
  assert.equal(calls[3].options.query.organizationId, id)
  assert.equal(calls[4].url, '/api/platform/audit-log/' + id)
  assert.ok(calls.every(c => c.options.cache === 'no-store' && c.options.retry === 0))
})
test('backend source guards enforce authorization, scope, bounded queries and safe detail projection', () => {
  const r = read('../backend/Repositories/UserRepository.AuditRead.cs')
  const c = read('../backend/Controllers/AuditLogController.cs')
  assert.match(c, /\[Authorize\]/)
  assert.match(c, /NoStore = true/)
  assert.match(r, /IsolationLevel\.RepeatableRead/)
  assert.match(r, /Platform\.auditLog\.view', 'Platform\.all'/)
  assert.match(r, /p\.organization_id = @org AND p\.permission_key IN \('AuditLog\.view', 'AuditLog\.all'\)/)
  assert.match(r, /if \(allowed != 1 .*throw Denied\(\)/)
  assert.match(r, /@platform = 0 AND a\.organization_id = @org/)
  assert.match(r, /a\.id < @before/)
  assert.match(r, /a\.created_at >= @from/)
  assert.match(r, /a\.created_at < @to/)
  assert.match(r, /to\?\.AddDays\(1\)/)
  assert.match(r, /query\.PageSize is < 1 or > 100/)
  assert.match(r, /AuditScope \+ " AND a\.id = @id;"/)
  assert.match(r, /OCTET_LENGTH\(a\.details\) <= 32768/)
  assert.match(r, /ProjectAuditDetails\(entry\.Action, AuditText\(reader, "safe_candidate"\)\)/)
  assert.match(r, /if \(platform\)[\s\S]*?SELECT id, name FROM organizations/)
  assert.doesNotMatch(r, /SELECT\s+a\.\*/)
})
