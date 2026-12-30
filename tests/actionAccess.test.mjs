import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import {
  createActionDetailReadSession,
  formatActionApiError,
  formatActionJoinCode,
  mapActionSummary,
  toActionItem,
} from '../app/lib/actionsApiModel.ts'

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

const summary = {
  id: '7', organizationId: '1', title: 'Lager', startDate: '2027-05-01', endDate: '2027-05-03',
  scope: 'Stamm', icon: 'tent', color: 'indigo', stickers: [], locationName: '', locationAddress: '',
  locationLat: null, locationLon: null, participantsCount: null, helpersCount: null, participantsLabel: '',
  hasContent: false, isAssigned: false, revision: 1, createdAt: 'x', updatedAt: 'x',
}
const accessError = {
  statusCode: 403,
  data: { errorCode: 'ACTION_ACCESS_REQUIRED', detail: 'Du bist noch nicht Teil dieser Aktion.' },
}

test('cards know whether the action may be opened', () => {
  assert.equal(toActionItem(mapActionSummary({ ...summary, canAccess: false }, '1')).canAccess, false)
  assert.equal(toActionItem(mapActionSummary({ ...summary, canAccess: true }, '1')).canAccess, true)
})

test('join codes are grouped and join errors keep the server text', () => {
  assert.equal(formatActionJoinCode('ABCD2345'), 'ABCD-2345')
  assert.equal(formatActionApiError(accessError), 'Du bist noch nicht Teil dieser Aktion.')
})

test('losing access also closes an already loaded action', async () => {
  const states = []
  const session = createActionDetailReadSession(
    () => ({ userId: '2', organizationId: '1', actionId: '7' }),
    () => Promise.reject(accessError),
    state => states.push(state),
  )
  await session.load({ silent: true })
  assert.equal(states.at(-1).status, 'error')
  assert.equal(states.at(-1).item, null)
  assert.equal(states.at(-1).accessRequired, true)
})

test('every backend method for a single action runs through the access gate', async () => {
  for (const file of ['ActionRepository.cs', 'ActionRepository.JoinCode.cs', 'ActionPlannerRepository.cs']) {
    const source = await read(`backend/Repositories/${file}`)
    const methods = source.split(/\n {2}public Task/).slice(1)
    assert.ok(methods.length > 0)
    for (const method of methods) {
      const signature = method.slice(0, method.indexOf('=>'))
      if (!signature.includes('ulong actionId') || signature.includes('JoinWithCodeAsync')) continue
      assert.match(method.slice(signature.length), /^=>\s+ExecuteForActionAsync/, `${file}: ${signature.slice(0, 80)}`)
    }
  }
})

test('live updates are limited and join codes stay out of the audit log', async () => {
  const events = await read('backend/Controllers/RealtimeEventsController.cs')
  assert.match(events, /LimitToAccessAsync\(evt, userId, organizationId, ct\)/)
  assert.match(events, /JsonSerializer\.Serialize\(visible,/)
  const join = await read('backend/Repositories/ActionRepository.JoinCode.cs')
  assert.match(join, /"Action\.join_code\.create" : "Action\.join_code\.renew", null, ct\)/)
  assert.match(join, /FixedTimeEquals/)
})
