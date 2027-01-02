import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const read = async path => (await readFile(new URL(`../${path}`, import.meta.url), 'utf8')).replaceAll('\r\n', '\n')

test('AKs und Personen verwaltet nur die AK-Leitung', async () => {
  const repository = await read('backend/Repositories/ActionRepository.cs')
  const section = repository.slice(repository.indexOf('// Workgroups & members'), repository.indexOf('// Tasks\n'))
  assert.equal(section.match(/EnsureActiveActionAsync\(/g).length, 4)
  assert.equal(section.match(/EnsureActiveActionAsync\([^\n]*\n\s+await RequirePeopleManagerAsync\(/g).length, 4)
  assert.equal(section.match(/await ValidateMemberChangeAsync\(/g).length, 2)
})

test('Neue Aktionen erhalten eine AK-Leitung mit Ersteller', async () => {
  const repository = await read('backend/Repositories/ActionRepository.cs')
  const create = repository.slice(repository.indexOf('> CreateAsync('), repository.indexOf('> UpdateAsync('))
  assert.match(create, /CreateLeadWorkgroupAsync\(c, t, orgId, actionId, actorId, ct\)/)
})

test('Teilnehmendenliste wird serverseitig gekürzt', async () => {
  const repository = await read('backend/Repositories/ActionRepository.cs')
  assert.match(repository, /canManagePeople \? participantMembers : RedactParticipantMembers\(participantMembers\)/)
  assert.match(repository, /new ActionParticipantMemberDto\(null, m\.Name, ""\)/)
  assert.match(repository, /values = await KeepStoredParticipantsAsync\(/)
})

test('Nach dem Erstellen bleibt die Aktionsübersicht offen', async () => {
  const page = await read('app/pages/actions/index.vue')
  assert.doesNotMatch(page, /router\.push/)
})
