import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')

const { outputText, diagnostics } = ts.transpileModule(
  readFileSync(new URL('../app/lib/materialLogEntries.ts', import.meta.url), 'utf8'),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      strict: true,
    },
    reportDiagnostics: true,
  },
)
assert.equal(diagnostics.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0)

const mod = { exports: {} }
runInNewContext(outputText, { module: mod, exports: mod.exports, AbortController })

const {
  mapMaterialLogEntry,
  mapMaterialLogPage,
  toTimelineLogEntry,
  normalizeMaterialLogCreatePayload,
  normalizeMaterialLogUpdatePayload,
  normalizeMaterialLogFlagsPayload,
  materialLogsPath,
  materialLogEntryPath,
  materialLogRevisionQuery,
  createMaterialLogSession,
  isMaterialLogRevisionConflict,
  materialLogErrorMessage,
} = mod.exports

const scope = { userId: '2', organizationId: '10', materialId: 7 }

function rawEntry(id = '200', extra = {}) {
  return {
    id,
    organizationId: '10',
    materialId: 7,
    authorUserId: '2',
    authorName: 'Hannah Muster',
    entryType: 'note',
    body: 'Leicht feucht verpackt.',
    isPinned: false,
    isResolved: false,
    resolvedAt: null,
    revision: 1,
    createdAt: '2026-12-29T14:35:10.000000',
    updatedAt: '2026-12-29T14:35:10.000000',
    ...extra,
  }
}

function page(entries = [rawEntry()], nextBeforeId = null, extra = {}) {
  return {
    organizationId: '10',
    materialId: 7,
    entries,
    nextBeforeId,
    ...extra,
  }
}

function fixture() {
  let context = scope
  let state
  const requests = []
  const session = createMaterialLogSession(
    () => context,
    (ctx, before, signal) => new Promise((resolve, reject) => {
      requests.push({ ctx, before, signal, resolve, reject })
    }),
    (next) => { state = next },
  )
  return {
    ...session,
    requests,
    get state() { return state },
    setContext: (next) => {
      context = next
      session.invalidate()
    },
  }
}

const fullPage = page(Array.from({ length: 100 }, (_, i) => rawEntry(String(200 - i))), '101')

test('maps log entry preserving exact bigint IDs and DB wall-clock timestamp', () => {
  const maxId = '18446744073709551615'
  const mapped = mapMaterialLogEntry(
    rawEntry(maxId, {
      authorUserId: '9999999999999999999',
      entryType: 'issue',
      isPinned: true,
      isResolved: true,
      resolvedAt: '2026-12-29T16:12:00.123456',
      revision: 3,
    }),
    scope,
  )
  assert.equal(mapped.id, maxId)
  assert.equal(mapped.authorUserId, '9999999999999999999')
  assert.equal(mapped.revision, 3)
  assert.equal(mapped.createdAt, '2026-12-29T14:35:10.000000')
  assert.equal(mapped.resolvedAt, '2026-12-29T16:12:00.123456')

  const ui = toTimelineLogEntry(mapped, { canModifyBody: false })
  assert.equal(ui.type, 'damage')
  assert.equal(ui.date, '29.12.2026 · 14:35')
  assert.equal(ui.pinned, true)
  assert.equal(ui.resolved, true)
  assert.equal(ui.readonly, true)
})

test('explicitly passes pinned=false for unpinned issues so UI does not auto-pin them', () => {
  const entry = mapMaterialLogEntry(rawEntry('5', { entryType: 'issue', isPinned: false }), scope)
  const ui = toTimelineLogEntry(entry, { canModifyBody: true })
  assert.equal(ui.type, 'damage')
  assert.equal(ui.pinned, false)
  assert.equal(ui.readonly, false)
})

test('rejects cross-organization and cross-material entries and pages', () => {
  assert.throws(() => mapMaterialLogEntry(rawEntry('1', { organizationId: '11' }), scope))
  assert.throws(() => mapMaterialLogEntry(rawEntry('1', { materialId: 8 }), scope))
  assert.throws(() => mapMaterialLogPage(page([], null, { organizationId: '11' }), scope, null))
  assert.throws(() => mapMaterialLogPage(page([], null, { materialId: 8 }), scope, null))
})

test('rejects invalid entry types, control chars, broken resolvedAt invariants, and bad revisions', () => {
  assert.throws(() => mapMaterialLogEntry(rawEntry('1', { entryType: 'booking' }), scope))
  assert.throws(() => mapMaterialLogEntry(rawEntry('1', { body: '   ' }), scope))
  assert.throws(() => mapMaterialLogEntry(rawEntry('1', { body: 'a'.repeat(2001) }), scope))
  assert.throws(() => mapMaterialLogEntry(rawEntry('1', { body: 'bad\u0000text' }), scope))
  assert.throws(() => mapMaterialLogEntry(rawEntry('1', { isResolved: true, resolvedAt: null }), scope))
  assert.throws(() => mapMaterialLogEntry(rawEntry('1', { isResolved: false, resolvedAt: '2026-12-29T14:35:10.000000' }), scope))
  assert.throws(() => mapMaterialLogEntry(rawEntry('1', { revision: 0 }), scope))
  assert.throws(() => materialLogRevisionQuery(0))
  assert.throws(() => materialLogsPath('0', 7))
  assert.throws(() => materialLogEntryPath('10', 7, 'abc'))
  assert.equal(materialLogRevisionQuery(4).revision, 4)
})

test('validates and trims create, update, and flags payloads', () => {
  assert.deepEqual(
    { ...normalizeMaterialLogCreatePayload({ entryType: 'info', body: '  Kurzer Hinweis  ', isPinned: true }) },
    { entryType: 'info', body: 'Kurzer Hinweis', isPinned: true },
  )
  assert.throws(() => normalizeMaterialLogCreatePayload({ entryType: 'note', body: '   ' }))
  assert.deepEqual(
    { ...normalizeMaterialLogUpdatePayload({ body: '  Aktualisiert  ' }) },
    { body: 'Aktualisiert' },
  )
  assert.throws(() => normalizeMaterialLogFlagsPayload({}))
  assert.deepEqual({ ...normalizeMaterialLogFlagsPayload({ isResolved: true }) }, { isResolved: true })
})

test('cursor pagination requires full page and strictly descending bigint IDs', () => {
  assert.equal(mapMaterialLogPage(fullPage, scope, null).nextBeforeId, '101')
  assert.throws(() => mapMaterialLogPage(page([rawEntry('200')], '200'), scope, null))
  assert.throws(() => mapMaterialLogPage(page([rawEntry('101')]), scope, '101'))
  assert.throws(() => mapMaterialLogPage(page([rawEntry('10'), rawEntry('10')]), scope, null))
})

test('stale responses after switching material or organization are ignored', async () => {
  const f = fixture()
  const oldReq = f.reload()
  f.setContext({ ...scope, organizationId: '11', materialId: 8 })
  const nextReq = f.reload()
  assert.equal(f.requests[0].signal.aborted, true)
  f.requests[1].resolve(page([], null, { organizationId: '11', materialId: 8 }))
  await nextReq
  f.requests[0].resolve(fullPage)
  await oldReq
  assert.equal(f.state.entries.length, 0)
  assert.equal(f.state.status, 'ready')
})

test('permission loss on paging clears previously loaded entries', async () => {
  const f = fixture()
  const initial = f.reload()
  f.requests[0].resolve(fullPage)
  await initial
  const older = f.loadOlder()
  f.requests[1].reject({ statusCode: 403 })
  await older
  assert.equal(f.state.status, 'error')
  assert.equal(f.state.entries.length, 0)
  assert.equal(f.state.nextBeforeId, null)
})

test('upsert and remove ignore mismatched context keys and keep descending ID order', async () => {
  const f = fixture()
  const initial = f.reload()
  f.requests[0].resolve(page([rawEntry('10')]))
  await initial
  const key = f.getContextKey()
  const newer = mapMaterialLogEntry(rawEntry('20'), scope)
  f.upsert(newer, 'wrong-key')
  assert.equal(f.state.entries.length, 1)
  f.upsert(newer, key)
  assert.deepEqual(Array.from(f.state.entries, e => e.id), ['20', '10'])
  f.remove('10', key)
  assert.deepEqual(Array.from(f.state.entries, e => e.id), ['20'])
})

test('recognizes optimistic concurrency conflicts and produces German error message', () => {
  const conflict = { statusCode: 409, data: { errorCode: 'MATERIAL_LOG_REVISION_CONFLICT' } }
  assert.equal(isMaterialLogRevisionConflict(conflict), true)
  assert.equal(isMaterialLogRevisionConflict({ statusCode: 409 }), false)
  assert.match(materialLogErrorMessage(conflict), /zwischenzeitlich geändert/i)
})

test('maps issue materialStatus to timeline title and validates allowed severities', () => {
  const damaged = mapMaterialLogEntry(rawEntry('30', { entryType: 'issue', materialStatus: 'Beschädigt' }), scope)
  const defect = mapMaterialLogEntry(rawEntry('31', { entryType: 'issue', materialStatus: 'Defekt' }), scope)
  assert.equal(damaged.materialStatus, 'Beschädigt')
  assert.equal(defect.materialStatus, 'Defekt')
  assert.equal(toTimelineLogEntry(damaged, { canModifyBody: true }).title, 'Beschädigt')
  assert.equal(toTimelineLogEntry(defect, { canModifyBody: true }).title, 'Defekt')
  assert.throws(() => mapMaterialLogEntry(rawEntry('32', { entryType: 'issue', materialStatus: 'Im Lager' }), scope))
  assert.deepEqual(
    { ...normalizeMaterialLogCreatePayload({ entryType: 'issue', materialStatus: 'Defekt', body: 'Gerissen' }) },
    { entryType: 'issue', materialStatus: 'Defekt', body: 'Gerissen', isPinned: false },
  )
  assert.throws(() => normalizeMaterialLogCreatePayload({ entryType: 'note', materialStatus: 'Defekt', body: 'Notiz' }))
})
