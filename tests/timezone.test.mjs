import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const ts = createRequire(import.meta.url)('typescript')
function load(path, imports = {}) {
  const module = { exports: {} }
  const result = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true },
    reportDiagnostics: true,
  })
  assert.equal(result.diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0)
  runInNewContext(result.outputText, { module, exports: module.exports, require: name => {
    assert.ok(name in imports, name)
    return imports[name]
  } })
  return module.exports
}
const format = load('../app/lib/format.ts')
const actions = load('../app/lib/actionsData.ts', { '@/lib/format': format })

test('Berlin winter, summer, midnight and DST transition', () => {
  assert.equal(format.formatTimeShort('2026-01-15T12:00:00Z'), '13:00')
  assert.equal(format.formatTimeShort('2026-07-15T12:00:00Z'), '14:00')
  assert.equal(format.formatDateDe('2026-07-15T23:00:00Z'), '16.07.2026')
  assert.equal(format.formatTimeShort('2026-03-29T00:59:00Z'), '01:59')
  assert.equal(format.formatTimeShort('2026-03-29T01:00:00Z'), '03:00')
  assert.equal(format.formatTimeShort('2026-10-25T01:00:00Z'), '02:00')
  assert.equal(format.formatTimeShort('2026-07-15T12:00:00+02:00'), '12:00')
})
test('date-only and legacy wall-clock values are not shifted', () => {
  assert.equal(format.formatDateDe('2026-07-15'), '15.07.2026')
  assert.equal(format.formatTimeShort('2026-07-15T12:00:00.123456'), '12:00')
  assert.equal(format.formatTimeShort('invalid'), '')
})
test('Berlin calendar day and action status cross midnight and DST correctly', () => {
  const now = new Date('2026-03-28T23:30:00Z')
  assert.equal(format.berlinCalendarDate(now).toISOString(), '2026-03-29T00:00:00.000Z')
  const action = { startDate: '2026-03-28', endDate: '2026-03-30', hasContent: true }
  assert.equal(actions.getDurationDays(action), 3)
  assert.equal(actions.isActionInPlanning(action, now), true)
  assert.equal(actions.isActionInPlanning({ ...action, isReady: true }, now), false)
  assert.equal(actions.isActionInPlanning(action, new Date('2026-03-30T22:30:00Z')), false)
  assert.equal(format.berlinCalendarDate(new Date('2026-12-31T23:30:00Z')).getUTCFullYear(), 2027)
})
