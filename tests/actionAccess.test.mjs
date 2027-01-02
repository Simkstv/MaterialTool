import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { buildActionJoinLink, parseActionJoinFragment } from '../app/lib/actionJoinLink.ts'
import {
  createActionDetailReadSession,
  formatActionApiError,
  formatActionJoinCode,
  listActionPeople,
  mapActionDetail,
  mapActionSummary,
  toActionItem,
} from '../app/lib/actionsApiModel.ts'

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

const summary = {
  id: '7', organizationId: '1', title: 'Lager', startDate: '2027-05-01', endDate: '2027-05-03',
  scope: 'Stamm', icon: 'tent', color: 'indigo', stickers: [], locationName: '', locationAddress: '',
  locationLat: null, locationLon: null, participantsCount: null, helpersCount: null, participantsLabel: '',
  hasContent: false, modules: [], isAssigned: false, revision: 1, createdAt: 'x', updatedAt: 'x',
}
const accessError = {
  statusCode: 403,
  data: { errorCode: 'ACTION_ACCESS_REQUIRED', detail: 'Du bist noch nicht Teil dieser Aktion.' },
}

test('cards know whether the action may be opened', () => {
  assert.equal(toActionItem(mapActionSummary({ ...summary, canAccess: false }, '1')).canAccess, false)
  assert.equal(toActionItem(mapActionSummary({ ...summary, canAccess: true }, '1')).canAccess, true)
})

test('a ready action is no longer in planning', () => {
  const planned = { ...summary, hasContent: true }
  assert.equal(toActionItem(mapActionSummary({ ...planned, isReady: true }, '1')).isReady, true)
  // Ein älteres Backend liefert das Feld noch nicht.
  assert.equal(toActionItem(mapActionSummary(planned, '1')).isReady, false)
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
})

test('join requests are mapped and missing for an older backend', () => {
  const lists = { participantMembers: [], workgroups: [], tasks: [], notes: [], attachments: [], materialItems: [], organizationMembers: [] }
  const detail = mapActionDetail({ ...summary, ...lists, canAccess: false, hasJoinRequest: true, joinRequestUserIds: ['18446744073709551615'] }, '1')
  assert.equal(detail.canAccess, false)
  assert.equal(detail.hasJoinRequest, true)
  assert.deepEqual(detail.joinRequestUserIds, ['18446744073709551615'])
  const older = mapActionDetail({ ...summary, ...lists }, '1')
  assert.equal(older.hasJoinRequest, false)
  assert.deepEqual(older.joinRequestUserIds, [])
})

test('every backend method for a single action runs through the access gate', async () => {
  // Wer nicht dabei ist, darf nur lesen und den eigenen Beitritt anfragen.
  const readable = ['GetByIdAsync', 'GetPlannerAsync', 'RequestJoinAsync', 'WithdrawJoinRequestAsync']
  for (const file of ['ActionRepository.cs', 'ActionRepository.JoinCode.cs', 'ActionRepository.JoinRequests.cs', 'ActionRepository.People.cs', 'ActionPlannerRepository.cs']) {
    const source = await read(`backend/Repositories/${file}`)
    const methods = source.split(/\n {2}public Task/).slice(1)
    assert.ok(methods.length > 0)
    for (const method of methods) {
      const signature = method.slice(0, method.indexOf('=>'))
      if (!signature.includes('ulong actionId') || signature.includes('JoinWithCodeAsync')) continue
      const gate = readable.some(name => signature.includes(`${name}(`)) ? /^=>\s+ExecuteForReadingAsync/ : /^=>\s+ExecuteForActionAsync/
      assert.match(method.slice(signature.length), gate, `${file}: ${signature.slice(0, 80)}`)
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

test('join links keep the code behind the # and reject broken links', () => {
  const link = { organizationId: '1', actionId: '18446744073709551615', code: 'ABCD2345' }
  const url = new URL(buildActionJoinLink('https://example.org', link))
  assert.equal(url.pathname + url.search, '/beitreten')
  assert.deepEqual(parseActionJoinFragment(url.hash), link)
  for (const broken of ['', '#', '#org=1&aktion=7', '#org=1&aktion=../x&code=ABCD2345', '#org=0&aktion=7&code=ABCD2345']) {
    assert.equal(parseActionJoinFragment(broken), null)
  }
})

test('the share dialog lists everyone with access and their role', () => {
  const people = listActionPeople({
    createdByUserId: '5',
    organizationMembers: ['1', '2', '3', '4', '5', '6'].map(id => ({ id })),
    participantMembers: [{ userId: '4', name: 'x', role: '' }, { userId: null, name: 'Gast', role: '' }],
    workgroups: [
      { kind: 'other', memberIds: ['1', '3'] },
      { kind: 'lead', memberIds: ['2'] },
      { kind: 'custom', memberIds: ['1', '2'] },
    ],
  })
  assert.deepEqual(people.map(person => [person.member.id, person.role, person.isCreator]), [
    ['2', 'AK-Leitung', false], ['1', 'Mitglied', false], ['3', 'Nicht zugeteilt', false],
    ['4', 'Teilnehmend', false], ['5', 'Nicht zugeteilt', true],
  ])
})
