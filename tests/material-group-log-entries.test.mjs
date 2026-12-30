import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')

function load(path, imports = {}) {
  const { outputText, diagnostics } = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true },
    reportDiagnostics: true,
  })
  assert.equal(diagnostics.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0)
  const module = { exports: {} }
  runInNewContext(outputText, {
    module,
    exports: module.exports,
    AbortController,
    require: (name) => {
      if (!(name in imports)) throw new Error(`Unexpected import: ${name}`)
      return imports[name]
    },
  })
  return module.exports
}

const materialRead = load('../app/lib/materialRead.ts')
const materialWrite = load('../app/lib/materialWrite.ts')
const materialGroups = load('../app/lib/materialGroups.ts', {
  '@/lib/materialRead': materialRead,
  '@/lib/materialWrite': materialWrite,
})
const materialLogEntries = load('../app/lib/materialLogEntries.ts', {
  '@/lib/materialRead': materialRead,
  '@/lib/materialWrite': materialWrite,
})
const groupLog = load('../app/lib/materialGroupLogEntries.ts', {
  '@/lib/materialGroups': materialGroups,
  '@/lib/materialLogEntries': materialLogEntries,
})

const org = '18446744073709551615'
const baseGroupRow = (extra = {}) => ({
  sourceType: 'group',
  id: '10',
  organizationId: org,
  groupId: 3,
  materialId: null,
  materialName: null,
  authorUserId: '7',
  authorName: 'Hannah',
  entryType: 'note',
  body: 'Nach dem Lager trocken eingelagert.',
  isPinned: false,
  isResolved: false,
  resolvedAt: null,
  revision: 1,
  createdAt: '2026-10-19T14:30:00.000000',
  updatedAt: '2026-10-19T14:30:00.000000',
  ...extra,
})
const baseMaterialRow = (extra = {}) => ({
  ...baseGroupRow(),
  sourceType: 'material',
  id: '10',
  materialId: 42,
  materialName: 'Abspannseil Kothe',
  entryType: 'issue',
  body: 'Abspannseil gerissen.',
  isPinned: true,
  ...extra,
})

test('maps group and material entries with distinct timeline IDs and preserves BIGINT strings', () => {
  const mapped = groupLog.mapMaterialGroupLogFeed({
    organizationId: org,
    groupId: 3,
    entries: [baseGroupRow(), baseMaterialRow()],
  }, org, 3)

  assert.equal(mapped.length, 2)
  assert.equal(mapped[0].timelineId, 'group:10')
  assert.equal(mapped[1].timelineId, 'material:10')

  const groupTimeline = groupLog.toGroupTimelineEntry(mapped[0])
  assert.equal(groupTimeline.readonly, false)
  assert.equal(groupTimeline.sourceLabel, undefined)

  const materialTimeline = groupLog.toGroupTimelineEntry(mapped[1])
  assert.equal(materialTimeline.readonly, true)
  assert.equal(materialTimeline.sourceLabel, 'Abspannseil Kothe')
  assert.equal(materialTimeline.sourceId, '42')
  assert.equal(materialTimeline.type, 'damage')
  assert.equal(materialTimeline.pinned, true)
})

test('rejects cross-organization, cross-group, invalid source invariants, and duplicates', () => {
  assert.throws(() => groupLog.mapMaterialGroupLogEntry(baseGroupRow({ organizationId: '2' }), org, 3))
  assert.throws(() => groupLog.mapMaterialGroupLogEntry(baseGroupRow({ groupId: 4 }), org, 3))
  assert.throws(() => groupLog.mapMaterialGroupLogEntry(baseGroupRow({ materialId: 1 }), org, 3))
  assert.throws(() => groupLog.mapMaterialGroupLogEntry(baseMaterialRow({ materialId: null }), org, 3))
  assert.throws(() => groupLog.mapMaterialGroupLogEntry(baseMaterialRow({ materialName: '' }), org, 3))
  assert.throws(() => groupLog.mapMaterialGroupLogFeed({
    organizationId: org,
    groupId: 3,
    entries: [baseGroupRow(), baseGroupRow()],
  }, org, 3))
})

test('stale responses after switching group or organization are ignored', async () => {
  let context = { userId: '1', organizationId: org, groupId: 3 }
  let state = groupLog.emptyMaterialGroupLogState()
  const requests = []
  const session = groupLog.createMaterialGroupLogSession(
    () => context,
    (scope, signal) => {
      let resolve
      const promise = new Promise((ok) => { resolve = ok })
      requests.push({ scope, signal, resolve })
      return promise
    },
    (next) => { state = next },
  )

  const first = session.reload()
  context = { userId: '1', organizationId: org, groupId: 9 }
  const second = session.reload()
  assert.equal(requests[0].signal.aborted, true)
  requests[1].resolve({ organizationId: org, groupId: 9, entries: [] })
  await second
  requests[0].resolve({ organizationId: org, groupId: 3, entries: [baseGroupRow()] })
  await first
  assert.equal(state.status, 'ready')
  assert.equal(state.entries.length, 0)
})

test('maps info/check/issue/note types to valid MaterialTimelineLog types and handles group revision conflicts', () => {
  const mapped = groupLog.mapMaterialGroupLogFeed({
    organizationId: org,
    groupId: 3,
    entries: [
      baseGroupRow({ id: '1', entryType: 'note' }),
      baseGroupRow({ id: '2', entryType: 'info' }),
      baseGroupRow({ id: '3', entryType: 'check' }),
      baseGroupRow({ id: '4', entryType: 'issue' }),
    ],
  }, org, 3)

  assert.deepEqual(
    mapped.map(entry => groupLog.toGroupTimelineEntry(entry).type),
    ['note', 'note', 'checked', 'damage'],
  )
  assert.deepEqual(
    mapped.map(entry => groupLog.toGroupTimelineEntry(entry).title),
    ['Notiz', 'Hinweis', 'Geprüft & OK', 'Mangel'],
  )

  const conflictErr = { statusCode: 409, data: { errorCode: 'MATERIAL_GROUP_LOG_REVISION_CONFLICT' } }
  assert.equal(groupLog.isMaterialLogRevisionConflict(conflictErr), true)
  assert.equal(
    groupLog.materialLogErrorMessage(conflictErr, 'Fallback'),
    'Der Logbucheintrag wurde zwischenzeitlich geändert. Das Logbuch wurde aktualisiert.',
  )
  assert.equal(groupLog.materialLogErrorMessage(new Error('boom'), 'Speichern fehlgeschlagen.'), 'Speichern fehlgeschlagen.')

  let invalidErr
  try {
    groupLog.mapMaterialGroupLogEntry({}, org, 3)
  } catch (err) {
    invalidErr = err
  }
  assert.equal(groupLog.materialLogErrorMessage(invalidErr, 'Fallback'), 'Die API hat ungültige Gruppen-Logbuchdaten geliefert.')
})

test('silent reload preserves entries while loading and on transient errors, clears on fatal errors', async () => {
  const context = { userId: '1', organizationId: org, groupId: 3 }
  const states = []
  let state = groupLog.emptyMaterialGroupLogState()
  const requests = []
  const session = groupLog.createMaterialGroupLogSession(
    () => context,
    (scope, signal) => {
      let resolve, reject
      const promise = new Promise((ok, fail) => { resolve = ok; reject = fail })
      requests.push({ scope, signal, resolve, reject })
      return promise
    },
    (next) => { state = next; states.push({ status: next.status, count: next.entries.length }) },
  )

  const initial = session.reload()
  requests[0].resolve({ organizationId: org, groupId: 3, entries: [baseGroupRow()] })
  await initial
  assert.equal(state.status, 'ready')
  assert.equal(state.entries.length, 1)
  states.length = 0

  // Silent reload does not emit loading or clear existing entries.
  const silentOk = session.reload({ silent: true })
  assert.equal(state.status, 'ready')
  assert.equal(state.entries.length, 1)
  assert.deepEqual(states, [])
  requests[1].resolve({ organizationId: org, groupId: 3, entries: [baseGroupRow(), baseMaterialRow()] })
  await silentOk
  assert.equal(state.status, 'ready')
  assert.equal(state.entries.length, 2)

  // Transient error during silent reload keeps existing entries.
  const silentTransient = session.reload({ silent: true })
  requests[2].reject({ statusCode: 500 })
  await silentTransient
  assert.equal(state.status, 'ready')
  assert.equal(state.entries.length, 2)

  // Permission loss during silent reload clears entries and surfaces error.
  const silentForbidden = session.reload({ silent: true })
  requests[3].reject({ statusCode: 403 })
  await silentForbidden
  assert.equal(state.status, 'error')
  assert.equal(state.entries.length, 0)
})

test('maps issue materialStatus on member material entries to Beschädigt/Defekt titles', () => {
  const mapped = groupLog.mapMaterialGroupLogFeed({
    organizationId: org,
    groupId: 3,
    entries: [
      baseMaterialRow({ id: '1', materialStatus: 'Beschädigt' }),
      baseMaterialRow({ id: '2', materialStatus: 'Defekt' }),
    ],
  }, org, 3)
  assert.deepEqual(
    mapped.map(entry => groupLog.toGroupTimelineEntry(entry).title),
    ['Beschädigt', 'Defekt'],
  )
  assert.throws(() => groupLog.mapMaterialGroupLogEntry(baseMaterialRow({ materialStatus: 'Im Lager' }), org, 3))
})
