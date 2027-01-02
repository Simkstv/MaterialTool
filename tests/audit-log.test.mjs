import { globSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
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
const modules = load('../app/lib/organizationModules.ts', { require: () => ({}) })
const legal = load('../app/lib/legalDocuments.ts')
const labels = load('../app/lib/auditLabels.ts', {
  require: name => name === './legalDocuments' ? legal : modules,
})
const { auditLogApi } = load('../app/services/auditLogApi.ts', {
  require: () => labels,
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
  assert.equal(calls[0].options.query.searchActions, undefined)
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

test('every action the backend writes has a German label', () => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const source = globSync('backend/{Controllers,services,Repositories}/**/*.cs', { cwd: root })
    .concat(globSync('backend/sql/migrations/*.sql', { cwd: root })).map(file => read('../' + file)).join('\n')
  const permissions = new Set([...read('../backend/sql/materialtool.sql')
    .matchAll(/\(\d+, '([A-Za-z.]+)', '[A-Za-z]+', '[^']*', '(?:Organization|Platform)'\)/g)].map(match => match[1]))
  const written = new Set([...source.matchAll(
    /["']((?:Auth|User|Role|Organization|Platform|MasterData|Action|ActionPlannerBlock|Cookbook|Material[A-Za-z]*|QRCode|Damage)(?:\.[A-Za-z0-9_]+)+)["']/g,
  )].map(match => match[1]))
  for (const status of ['active', 'suspended', 'archived']) written.add(`Organization.status.${status}`)
  assert.ok(written.size > 120)
  const missing = [...written].filter(key => !permissions.has(key) && labels.auditActionLabel(key) === key)
  assert.deepEqual(missing, [])
  assert.equal(labels.auditActionLabel('Role.assign'), 'Rolle zugewiesen')
  assert.equal(labels.auditActionLabel('Old.key'), 'Old.key')
})
test('access grant actions have German labels', () => {
  for (const [action, label] of [
    ['grant', 'Zugriff gestartet'], ['end', 'Zugriff beendet'], ['read', 'Lesezugriff'],
    ['change', 'Änderungszugriff'], ['delete', 'Löschzugriff'],
  ]) assert.equal(labels.auditActionLabel(`OrganizationAccess.${action}`), label)
  assert.equal(labels.auditTargetLabel({ targetType: 'organization_access_grant', targetId: '7', targetName: null }), 'Zugriffsfreigabe Nr. 7')
})
test('access activities name kind and area without claiming success', () => {
  const policy = read('../backend/services/OrganizationAccessPolicy.cs')
  const areas = [...policy.slice(policy.indexOf('string Area(')).matchAll(/=> "([A-Za-z]+)"/g)].map(match => match[1])
  assert.ok(areas.length >= 9)
  for (const area of areas) assert.notEqual(labels.accessAreaLabel(area), area, area)
  assert.equal(labels.accessAreaLabel('neu'), labels.accessAreaLabel('other'))
  assert.equal(labels.accessActivityLabel({ kind: 'read', area: 'members' }), 'Lesezugriff auf „Mitglieder“')
  assert.equal(labels.accessActivityLabel({ kind: 'change', area: 'roles' }), 'Änderungszugriff auf „Rollen und Berechtigungen“')
  assert.equal(labels.accessActivityLabel({ kind: 'delete', area: 'locations' }), 'Löschzugriff auf „Lagerorte“')
  assert.deepEqual(JSON.parse(JSON.stringify(labels.auditDetailRows({ grantId: '7', method: 'GET', route: 'api/x' }))), [
    { label: 'Zugriffsfreigabe', values: ['7'] }, { label: 'Methode', values: ['GET'] }, { label: 'Schnittstelle', values: ['api/x'] },
  ])
})
test('filter groups and search use the displayed labels', () => {
  const groups = labels.groupAuditActions(['Role.assign', 'Old.key', 'Role.create'])
  assert.deepEqual(JSON.parse(JSON.stringify(groups)), [
    { label: 'Rollen und Berechtigungen', actions: [
      { key: 'Role.create', label: 'Rolle erstellt' }, { key: 'Role.assign', label: 'Rolle zugewiesen' }] },
    { label: 'Weitere', actions: [{ key: 'Old.key', label: 'Old.key' }] },
  ])
  assert.deepEqual([...labels.auditActionsMatching(' ROLLE zugew')], ['Role.assign'])
  assert.equal(labels.auditActionsMatching(' ').length, 0)
  // The backend accepts at most 8000 characters of this shape.
  const widest = labels.auditActionsMatching('e').join(',')
  assert.ok(widest.length < 6000)
  assert.match(widest, /^[A-Za-z0-9_.,]*$/)
})
test('targets and details read as text', () => {
  const target = (targetType, targetId, targetName = null) => labels.auditTargetLabel({ targetType, targetId, targetName })
  assert.equal(target('role', '4', 'Materialwart'), 'Rolle „Materialwart“')
  assert.equal(target('role', '4'), 'Rolle Nr. 4')
  assert.equal(target('platform_settings', '1'), 'Systemeinstellungen')
  assert.equal(target('platform_content', 'impressum'), 'Impressum')
  assert.equal(target(null, null), '—')
  assert.deepEqual(JSON.parse(JSON.stringify(labels.auditDetailRows({ added: ['Kann Rezepte erstellen'], removed: [], cookbook: false }))), [
    { label: 'Hinzugefügte Berechtigungen', values: ['Kann Rezepte erstellen'] },
    { label: 'Entfernte Berechtigungen', values: ['Keine'] },
    { label: 'Kochbuch', values: ['Inaktiv'] },
  ])
})
