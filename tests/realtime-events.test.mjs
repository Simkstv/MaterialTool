import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const moduleObj = { exports: {} }
const { outputText, diagnostics } = ts.transpileModule(
  readFileSync(new URL('../app/lib/realtimeEvents.ts', import.meta.url), 'utf8'),
  {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true },
    reportDiagnostics: true,
  },
)
assert.equal(diagnostics.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0)
runInNewContext(outputText, { module: moduleObj, exports: moduleObj.exports, crypto: globalThis.crypto })

const {
  realtimeEventsPath,
  parseRealtimeEvent,
  mergeActionSummaryEvent,
  affectsOwnActionAssignment,
  resolvePlannerRealtimeEvent,
} = moduleObj.exports

test('realtimeEventsPath builds exact scoped SSE URLs and rejects invalid IDs', () => {
  assert.equal(realtimeEventsPath('10'), '/api/organizations/10/events')
  assert.equal(realtimeEventsPath('10', '20'), '/api/organizations/10/events?actionId=20')
  assert.throws(() => realtimeEventsPath('0'))
  assert.throws(() => realtimeEventsPath('abc'))
  assert.throws(() => realtimeEventsPath('10', '../20'))
})

test('parseRealtimeEvent validates org, action, type, and ignores malformed payloads', () => {
  const valid = JSON.stringify({
    type: 'planner.block.updated',
    organizationId: '10',
    actionId: '20',
    entityId: '101',
    revision: 3,
    actorUserId: '5',
    clientId: 'tab_abc-123',
    timestamp: '2026-12-30T00:00:00.000Z',
    payload: { id: '101' },
  })
  const parsed = parseRealtimeEvent(valid, '10', '20')
  assert.ok(parsed)
  assert.equal(parsed.type, 'planner.block.updated')
  assert.equal(parsed.entityId, '101')
  assert.equal(parsed.revision, 3)

  // Wrong organization or action must be rejected
  assert.equal(parseRealtimeEvent(valid, '11', '20'), null)
  assert.equal(parseRealtimeEvent(valid, '10', '21'), null)
  // Invalid JSON or unknown type
  assert.equal(parseRealtimeEvent('{bad json', '10'), null)
  assert.equal(parseRealtimeEvent(JSON.stringify({ type: 'unknown', organizationId: '10', actionId: '20' }), '10'), null)
})

test('mergeActionSummaryEvent upserts by revision, sorts by startDate, and handles archive', () => {
  const initial = [
    { id: '1', startDate: '2027-05-01', title: 'Alt', revision: 2 },
    { id: '2', startDate: '2027-07-01', title: 'Sommer', revision: 1 },
  ]
  const map = payload => payload

  // Older revision must not overwrite newer local item
  const stale = { type: 'action.updated', organizationId: '10', actionId: '1', revision: 1, payload: { id: '1', startDate: '2027-05-01', title: 'Veraltet', revision: 1 } }
  assert.deepEqual(mergeActionSummaryEvent(initial, stale, map, '7'), initial)

  // Newer revision updates in place
  const updated = { type: 'action.updated', organizationId: '10', actionId: '1', revision: 3, payload: { id: '1', startDate: '2027-08-01', title: 'Neu', revision: 3 } }
  const afterUpdate = mergeActionSummaryEvent(initial, updated, map, '7')
  assert.deepEqual([...afterUpdate.map(i => i.id)], ['2', '1'])
  assert.equal(afterUpdate[1].title, 'Neu')

  // Create inserts sorted
  const created = { type: 'action.created', organizationId: '10', actionId: '3', revision: 1, payload: { id: '3', startDate: '2027-01-10', title: 'Winter', revision: 1 } }
  const afterCreate = mergeActionSummaryEvent(afterUpdate, created, map, '7')
  assert.deepEqual([...afterCreate.map(i => i.id)], ['3', '2', '1'])

  // Archive removes
  const archived = { type: 'action.archived', organizationId: '10', actionId: '2', revision: 2, payload: null }
  const afterArchive = mergeActionSummaryEvent(afterCreate, archived, map, '7')
  assert.deepEqual([...afterArchive.map(i => i.id)], ['3', '1'])
})

test('mergeActionSummaryEvent never takes over the assignment of another user', () => {
  const map = payload => payload
  const items = [
    { id: '1', startDate: '2027-05-01', revision: 1, isAssigned: false },
    { id: '2', startDate: '2027-06-01', revision: 1, isAssigned: true },
  ]
  const event = (type, actorUserId, payload) => ({ type, organizationId: '10', actionId: payload.id, actorUserId, payload })
  const assigned = (list, id) => list.find(item => item.id === id).isAssigned

  // The payload describes the sender (user 5), not the recipient (user 7)
  const foreign = mergeActionSummaryEvent(items, event('action.updated', '5', { ...items[0], revision: 2, isAssigned: true }), map, '7')
  assert.equal(assigned(foreign, '1'), false)
  const own = mergeActionSummaryEvent(items, event('action.updated', '5', { ...items[1], revision: 2, isAssigned: false }), map, '7')
  assert.equal(assigned(own, '2'), true)
  const created = mergeActionSummaryEvent(items, event('action.created', '5', { id: '3', startDate: '2027-07-01', revision: 1, isAssigned: true }), map, '7')
  assert.equal(assigned(created, '3'), false)

  // Changes from another tab of the same user are authoritative
  const sameUser = mergeActionSummaryEvent(items, event('action.updated', '7', { ...items[0], revision: 2, isAssigned: true }), map, '7')
  assert.equal(assigned(sameUser, '1'), true)
})

test('affectsOwnActionAssignment asks for a reload when others may have changed the assignment', () => {
  assert.equal(affectsOwnActionAssignment({ type: 'action.updated', actorUserId: '5' }, '7'), true)
  assert.equal(affectsOwnActionAssignment({ type: 'action.created', actorUserId: '5' }, '7'), true)
  assert.equal(affectsOwnActionAssignment({ type: 'action.updated', actorUserId: '7' }, '7'), false)
  assert.equal(affectsOwnActionAssignment({ type: 'action.workgroup.changed', actorUserId: '7' }, '7'), true)
  assert.equal(affectsOwnActionAssignment({ type: 'action.task.changed', actorUserId: '5' }, '7'), false)
})

test('resolvePlannerRealtimeEvent updates clean blocks and protects dirty or deleted open blocks', () => {
  const initial = [{ id: '101', title: 'Original', revision: 1 }]
  const map = payload => payload

  // Clean update applies immediately
  const updateEvt = {
    type: 'planner.block.updated',
    organizationId: '10',
    actionId: '20',
    entityId: '101',
    revision: 2,
    payload: { id: '101', title: 'Remote v2', revision: 2 },
  }
  const cleanResult = resolvePlannerRealtimeEvent(initial, updateEvt, { blockId: '101', isDirty: false }, map)
  assert.equal(cleanResult.conflict, null)
  assert.equal(cleanResult.events[0].title, 'Remote v2')

  // Stale revision is ignored
  const staleResult = resolvePlannerRealtimeEvent(cleanResult.events, {
    ...updateEvt,
    revision: 1,
    payload: { id: '101', title: 'Old v1', revision: 1 },
  }, null, map)
  assert.equal(staleResult.events[0].title, 'Remote v2')

  // Dirty open block is NOT overwritten and raises conflict
  const dirtyResult = resolvePlannerRealtimeEvent(initial, updateEvt, { blockId: '101', isDirty: true }, map)
  assert.equal(dirtyResult.events[0].title, 'Original')
  assert.ok(dirtyResult.conflict)
  assert.equal(dirtyResult.conflict.kind, 'updated')
  assert.equal(dirtyResult.conflict.blockId, '101')

  // Deleted open block removes from grid list but raises deleted conflict so drawer keeps draft
  const deleteEvt = {
    type: 'planner.block.archived',
    organizationId: '10',
    actionId: '20',
    entityId: '101',
    revision: 3,
    payload: null,
  }
  const deletedResult = resolvePlannerRealtimeEvent(initial, deleteEvt, { blockId: '101', isDirty: false }, map)
  assert.equal(deletedResult.events.length, 0)
  assert.ok(deletedResult.conflict)
  assert.equal(deletedResult.conflict.kind, 'deleted')
  assert.equal(deletedResult.conflict.blockId, '101')
})
