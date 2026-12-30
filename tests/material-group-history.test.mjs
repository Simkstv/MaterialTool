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
    setTimeout,
    clearTimeout,
    require: name => {
      if (!(name in imports)) throw Error(name)
      return imports[name]
    },
  })
  return module.exports
}

const materialHistory = load('../app/lib/materialHistory.ts')
const {
  mapMaterialGroupHistoryPage,
  toGroupLockTimelineEntries,
  createMaterialGroupHistorySession,
  groupWriteFingerprint,
  createGroupAutosaveController,
} = load('../app/lib/materialGroupHistory.ts', {
  '@/lib/materialHistory': materialHistory,
})

const scope = { userId: '2', organizationId: '10', groupId: 7 }

function event(id = '200', extra = {}) {
  return {
    id,
    action: 'MaterialGroup.edit',
    actorName: 'Hannah Muster',
    createdAt: '2026-12-29T14:35:10.000000',
    changes: [],
    summary: null,
    ...extra,
  }
}

function page(entries = [event()], nextBeforeId = null, extra = {}) {
  return { organizationId: '10', groupId: 7, entries, nextBeforeId, ...extra }
}

function fixture() {
  let context = scope
  let state
  const requests = []
  const session = createMaterialGroupHistorySession(
    () => context,
    (ctx, before, signal) => new Promise((resolve, reject) => {
      requests.push({ ctx, before, signal, resolve, reject })
    }),
    next => { state = next },
  )
  return {
    ...session,
    requests,
    get state() { return state },
    setContext: next => { context = next; session.invalidate() },
  }
}

function fakeTimers() {
  let nextId = 1
  const pending = new Map()
  return {
    schedule: callback => {
      const id = nextId++
      pending.set(id, callback)
      return id
    },
    clearScheduled: id => {
      pending.delete(id)
    },
    get count() { return pending.size },
    runAll: async () => {
      const callbacks = [...pending.values()]
      pending.clear()
      for (const callback of callbacks) callback()
      await new Promise(resolve => setImmediate(resolve))
    },
  }
}

const firstPage = page(Array.from({ length: 100 }, (_, i) => event(String(200 - i))), '101')

test('maps enriched group audit event with exact bigint ID and DB wall-clock time', () => {
  const result = mapMaterialGroupHistoryPage(page([
    event('18446744073709551615', {
      changes: [
        { field: 'category', before: 'zelt', after: 'kueche' },
        { field: 'isLocked', before: 'false', after: 'true' },
        { field: 'itemCount', before: '2', after: '4' },
      ],
    }),
  ]), scope, null)
  assert.equal(result.entries[0].id, '18446744073709551615')
  assert.equal(result.entries[0].title, 'Gruppe bearbeitet')
  assert.equal(result.entries[0].date, '29.12.2026 · 14:35')
  assert.equal(result.entries[0].readonly, true)
  assert.equal(
    result.entries[0].text,
    'Kategorie: Zelt → Küche\nSperre: Entsperrt → Gesperrt\nMaterialpositionen: 2 → 4',
  )
})

test('maps legacy summary-only edit and create entries without inventing diffs', () => {
  const created = mapMaterialGroupHistoryPage(page([
    event('2', {
      action: 'MaterialGroup.create',
      actorName: '',
      summary: { name: 'Jurte 1', isLocked: false, itemCount: 3 },
    }),
    event('1', {
      action: 'MaterialGroup.edit',
      summary: { name: 'Jurte 1', isLocked: true, itemCount: 4 },
    }),
  ]), scope, null).entries
  assert.equal(created[0].title, 'Gruppe angelegt')
  assert.equal(created[0].author, 'Unbekannt')
  assert.equal(created[0].text, 'Name: Jurte 1\nSperre: Entsperrt\nMaterialpositionen: 3')
  assert.equal(created[1].text, 'Name: Jurte 1\nSperre: Gesperrt\nMaterialpositionen: 4')
})

test('maps archive entry and rejects summary or changes on delete', () => {
  const archived = mapMaterialGroupHistoryPage(page([
    event('1', { action: 'MaterialGroup.delete', changes: [], summary: null }),
  ]), scope, null).entries[0]
  assert.equal(archived.title, 'Gruppe archiviert')
  assert.equal(archived.text, undefined)
  assert.throws(() => mapMaterialGroupHistoryPage(page([
    event('1', { action: 'MaterialGroup.delete', summary: { name: 'Jurte' } }),
  ]), scope, null))
  assert.throws(() => mapMaterialGroupHistoryPage(page([
    event('1', { action: 'MaterialGroup.create', changes: [{ field: 'name', before: '', after: 'Jurte' }] }),
  ]), scope, null))
})

test('rejects foreign organization and group responses', () => {
  assert.throws(() => mapMaterialGroupHistoryPage(page([], null, { organizationId: '11' }), scope, null))
  assert.throws(() => mapMaterialGroupHistoryPage(page([], null, { groupId: 8 }), scope, null))
})

test('rejects unknown fields, actions, invalid summary and duplicate entries', () => {
  for (const entries of [
    [event('1', { action: 'Material.edit' })],
    [event('1', { changes: [{ field: 'password', before: 'x', after: 'y' }] })],
    [event('1', { summary: { itemCount: 251 } })],
    [event('1', { summary: { isLocked: 'yes' } })],
    [event(), event()],
  ]) {
    assert.throws(() => mapMaterialGroupHistoryPage(page(entries), scope, null))
  }
})

test('cursor requires full page and strictly descending IDs', () => {
  assert.equal(mapMaterialGroupHistoryPage(firstPage, scope, null).nextBeforeId, '101')
  assert.throws(() => mapMaterialGroupHistoryPage(page([event()], '200'), scope, null))
  assert.throws(() => mapMaterialGroupHistoryPage(page([event('101')]), scope, '101'))
})

test('older pages append and duplicate concurrent pagination requests are prevented', async () => {
  const f = fixture()
  const initial = f.reload()
  f.requests[0].resolve(firstPage)
  await initial
  const older = f.loadOlder()
  await f.loadOlder()
  assert.equal(f.requests.length, 2)
  assert.equal(f.requests[1].before, '101')
  f.requests[1].resolve(page([event('100')]))
  await older
  assert.equal(f.state.entries.length, 101)
  assert.equal(f.state.nextBeforeId, null)
})

test('late data after group or organization change is ignored', async () => {
  const f = fixture()
  const old = f.reload()
  f.setContext({ ...scope, groupId: 8, organizationId: '11' })
  const next = f.reload()
  assert.equal(f.requests[0].signal.aborted, true)
  f.requests[1].resolve(page([], null, { organizationId: '11', groupId: 8 }))
  await next
  f.requests[0].resolve(firstPage)
  await old
  assert.equal(f.state.entries.length, 0)
})

test('permission loss clears previously loaded group history entries', async () => {
  const f = fixture()
  const initial = f.reload()
  f.requests[0].resolve(firstPage)
  await initial
  const older = f.loadOlder()
  f.requests[1].reject({ statusCode: 403 })
  await older
  assert.equal(f.state.status, 'error')
  assert.equal(f.state.entries.length, 0)
  assert.equal(f.state.nextBeforeId, null)
})

test('no context sends no request and invalidation clears in-flight state', async () => {
  const f = fixture()
  f.setContext(null)
  await f.reload()
  assert.equal(f.requests.length, 0)
  f.setContext(scope)
  const pending = f.reload()
  f.invalidate()
  f.requests[0].resolve(firstPage)
  await pending
  assert.equal(f.state.status, 'idle')
  assert.equal(f.state.entries.length, 0)
})

test('groupWriteFingerprint normalizes whitespace and ignores revision', () => {
  const a = groupWriteFingerprint({
    name: '  Jurte ',
    category: 'zelt',
    notes: ' Hinweis ',
    isLocked: false,
    lockReason: 'ignored',
    revision: 1,
    items: [{ materialId: 1, amount: 2 }],
  })
  const b = groupWriteFingerprint({
    name: 'Jurte',
    category: 'zelt',
    notes: 'Hinweis',
    isLocked: false,
    lockReason: null,
    revision: 2,
    items: [{ materialId: 1, amount: 2 }],
  })
  assert.equal(a, b)
})

test('autosave coalesces rapid edits and skips no-op fingerprints', async () => {
  const timers = fakeTimers()
  let value = 'v1'
  let states = []
  const saved = []
  const controller = createGroupAutosaveController({
    getFingerprint: () => value,
    isValid: () => true,
    hasConflict: () => false,
    schedule: timers.schedule,
    clearScheduled: timers.clearScheduled,
    publish: next => states.push(next.status),
    save: async fp => { saved.push(fp); return { status: 'success' } },
  })
  controller.start('v1')
  controller.notifyChange()
  assert.equal(timers.count, 0)
  value = 'v2'
  controller.notifyChange()
  value = 'v3'
  controller.notifyChange()
  assert.equal(timers.count, 1)
  await timers.runAll()
  assert.deepEqual(saved, ['v3'])
  assert.equal(controller.state.status, 'saved')
})

test('autosave queues follow-up edit made while save is in flight', async () => {
  const timers = fakeTimers()
  let value = 'v1'
  let resolveFirst
  const saved = []
  const controller = createGroupAutosaveController({
    getFingerprint: () => value,
    isValid: () => true,
    hasConflict: () => false,
    schedule: timers.schedule,
    clearScheduled: timers.clearScheduled,
    publish: () => {},
    save: fp => {
      saved.push(fp)
      if (saved.length === 1) return new Promise(resolve => { resolveFirst = resolve })
      return Promise.resolve({ status: 'success' })
    },
  })
  controller.start('v1')
  value = 'v2'
  controller.notifyChange()
  const firstRun = timers.runAll()
  assert.equal(controller.state.status, 'saving')
  value = 'v3'
  controller.notifyChange()
  assert.equal(saved.length, 1)
  resolveFirst({ status: 'success' })
  await firstRun
  assert.equal(timers.count, 1)
  await timers.runAll()
  assert.deepEqual(saved, ['v2', 'v3'])
  assert.equal(controller.state.status, 'saved')
})

test('autosave never auto-retries failed writes and pauses on conflict', async () => {
  const timers = fakeTimers()
  let value = 'v1'
  let calls = 0
  let mode = 'error'
  const controller = createGroupAutosaveController({
    getFingerprint: () => value,
    isValid: () => true,
    hasConflict: () => false,
    schedule: timers.schedule,
    clearScheduled: timers.clearScheduled,
    publish: () => {},
    save: async () => {
      calls++
      return mode === 'error'
        ? { status: 'error', message: 'Fehler' }
        : { status: 'conflict', message: 'Konflikt' }
    },
  })
  controller.start('v1')
  value = 'v2'
  controller.notifyChange()
  await timers.runAll()
  assert.equal(calls, 1)
  assert.equal(controller.state.status, 'error')
  controller.notifyChange()
  assert.equal(timers.count, 0)
  assert.equal(calls, 1)

  mode = 'conflict'
  value = 'v3'
  controller.notifyChange()
  await timers.runAll()
  assert.equal(calls, 2)
  assert.equal(controller.state.status, 'conflict')
  value = 'v4'
  controller.notifyChange()
  assert.equal(timers.count, 0)
  assert.equal(calls, 2)
})

test('autosave cancellation clears timers and ignores late responses', async () => {
  const timers = fakeTimers()
  let value = 'v1'
  let resolveSave
  const controller = createGroupAutosaveController({
    getFingerprint: () => value,
    isValid: () => true,
    hasConflict: () => false,
    schedule: timers.schedule,
    clearScheduled: timers.clearScheduled,
    publish: () => {},
    save: () => new Promise(resolve => { resolveSave = resolve }),
  })
  controller.start('v1')
  value = 'v2'
  controller.notifyChange()
  assert.equal(timers.count, 1)
  controller.cancel()
  assert.equal(timers.count, 0)
  controller.start('v1')
  value = 'v2'
  controller.notifyChange()
  const running = timers.runAll()
  controller.cancel()
  resolveSave({ status: 'success' })
  await running
  assert.equal(controller.state.status, 'idle')
})

test('toGroupLockTimelineEntries emits only real lock/unlock transitions in frontend format', () => {
  const explicit = mapMaterialGroupHistoryPage(page([
    event('30', {
      changes: [{ field: 'isLocked', before: 'true', after: 'false' }],
    }),
    event('20', {
      changes: [{ field: 'itemCount', before: '5', after: '6' }],
    }),
    event('10', {
      changes: [
        { field: 'isLocked', before: 'false', after: 'true' },
        { field: 'lockReason', before: '', after: 'Wird gereinigt' },
      ],
    }),
  ]), scope, null).entries

  const explicitTimeline = toGroupLockTimelineEntries(explicit)
  assert.equal(explicitTimeline.length, 2)
  assert.equal(explicitTimeline[0].id, 'grp-unlock-30')
  assert.equal(explicitTimeline[0].title, 'Gruppe entsperrt')
  assert.equal(explicitTimeline[0].text, 'Sperre für Aktionsplanungen aufgehoben.')
  assert.equal(explicitTimeline[1].id, 'grp-lock-10')
  assert.equal(explicitTimeline[1].title, 'Gruppe gesperrt')
  assert.equal(explicitTimeline[1].text, 'Gruppe gesperrt: Wird gereinigt')

  // Legacy summary-only entries (like repeated item edits while unlocked) only emit on flips.
  const legacy = mapMaterialGroupHistoryPage(page([
    event('5', { summary: { name: 'Sudan 1', isLocked: false, itemCount: 6 } }),
    event('4', { summary: { name: 'Sudan 1', isLocked: true, itemCount: 6 } }),
    event('3', { summary: { name: 'Sudan 1', isLocked: false, itemCount: 6 } }),
    event('2', { summary: { name: 'Sudan 1', isLocked: false, itemCount: 7 } }),
    event('1', { summary: { name: 'Sudan 1', isLocked: false, itemCount: 8 } }),
  ]), scope, null).entries

  const legacyTimeline = toGroupLockTimelineEntries(legacy)
  assert.equal(legacyTimeline.length, 2)
  assert.equal(legacyTimeline[0].id, 'grp-unlock-5')
  assert.equal(legacyTimeline[1].id, 'grp-lock-4')
  assert.equal(legacyTimeline[1].text, 'Gruppe für Aktionsplanungen gesperrt.')
})

test('silent history reload keeps existing entries in place and only clears on fatal errors', async () => {
  const f = fixture()
  const initial = f.reload()
  f.requests[0].resolve(page([event('10')]))
  await initial
  assert.equal(f.state.status, 'ready')
  assert.equal(f.state.entries.length, 1)

  const silentOk = f.reload({ silent: true })
  assert.equal(f.state.status, 'ready')
  assert.equal(f.state.entries.length, 1)
  f.requests[1].resolve(page([event('11'), event('10')]))
  await silentOk
  assert.equal(f.state.status, 'ready')
  assert.equal(f.state.entries.length, 2)
  assert.equal(f.state.entries[0].id, '11')

  const silentTransient = f.reload({ silent: true })
  f.requests[2].reject({ statusCode: 500 })
  await silentTransient
  assert.equal(f.state.status, 'ready')
  assert.equal(f.state.entries.length, 2)

  const silentForbidden = f.reload({ silent: true })
  f.requests[3].reject({ statusCode: 403 })
  await silentForbidden
  assert.equal(f.state.status, 'error')
  assert.equal(f.state.entries.length, 0)
})
