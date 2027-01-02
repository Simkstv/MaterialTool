import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const module = { exports: {} }
const { outputText, diagnostics } = ts.transpileModule(
  readFileSync(new URL('../app/lib/actionsApiModel.ts', import.meta.url), 'utf8'),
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
runInNewContext(outputText, { module, exports: module.exports, AbortController })

const {
  MAX_ACTION_ATTACHMENT_BYTES,
  MAX_ACTION_STICKERS,
  actionsBasePath,
  actionDetailPath,
  actionAttachmentPath,
  isPositiveBigIntId,
  isValidIsoDate,
  buildPreselectedMonthDates,
  buildActionStickersUpdatePayload,
  normalizeActionStickersForApi,
  validateActionStickers,
  mapActionList,
  mapActionDetail,
  toActionItem,
  toActionSummary,
  validateActionWritePayload,
  validateActionAttachmentFile,
  createActionListReadSession,
  createActionDetailReadSession,
} = module.exports

const ORG_A = '18446744073709551614'
const ORG_B = '18446744073709551615'
const ACTION_1 = '9007199254740993'
const ACTION_2 = '9007199254740994'

function actionSummary(organizationId = ORG_A, extra = {}) {
  return {
    id: ACTION_1,
    organizationId,
    title: 'Sommerlager 2027',
    startDate: '2027-07-10',
    endDate: '2027-07-24',
    scope: 'Stamm',
    icon: 'tent',
    color: 'indigo',
    stickers: [],
    locationName: 'Zeltplatz Fuchsbau',
    locationAddress: 'Waldstraße 12, Westerwald',
    locationLat: 50.65,
    locationLon: 7.95,
    participantsCount: 40,
    helpersCount: 8,
    participantsLabel: '',
    hasContent: true,
    modules: ['planner', 'shopping', 'material'],
    revision: 1,
    createdAt: '2026-12-01T10:00:00.000000',
    updatedAt: '2026-12-01T10:00:00.000000',
    ...extra,
  }
}

function actionDetail(organizationId = ORG_A, actionId = ACTION_1, extra = {}) {
  return {
    ...actionSummary(organizationId, { id: actionId }),
    participantMembers: [{ userId: '101', name: 'Lea', role: 'Leitung' }],
    workgroups: [{
      id: '201',
      organizationId,
      actionId,
      name: 'AK Küche',
      icon: 'utensils',
      kind: 'custom',
      isProtected: false,
      position: 0,
      revision: 1,
      memberIds: ['101'],
      createdAt: '2026-12-01T10:00:00.000000',
      updatedAt: '2026-12-01T10:00:00.000000',
    }],
    tasks: [{
      id: '301',
      organizationId,
      actionId,
      title: 'Zeltplatz buchen',
      isDone: false,
      dueDate: '2027-02-01',
      assignedUserId: '101',
      assignedUserName: 'Lea',
      position: 0,
      revision: 1,
      createdAt: '2026-12-01T10:00:00.000000',
      updatedAt: '2026-12-01T10:00:00.000000',
    }],
    notes: [{
      id: '401',
      organizationId,
      actionId,
      authorUserId: '101',
      authorName: 'Lea',
      title: 'Anreise',
      body: 'Treffpunkt Bahnhof 09:00',
      isPinned: true,
      revision: 2,
      createdAt: '2026-12-01T10:00:00.000000',
      updatedAt: '2026-12-01T10:00:00.000000',
    }],
    attachments: [{
      id: '501',
      organizationId,
      actionId,
      uploadedByUserId: '101',
      uploadedByName: 'Lea',
      fileName: 'packliste.pdf',
      contentType: 'application/pdf',
      byteSize: 2048,
      sha256Hex: 'a'.repeat(64),
      revision: 1,
      createdAt: '2026-12-01T10:00:00.000000',
    }],
    materialItems: [{
      id: '601',
      organizationId,
      actionId,
      materialId: 12,
      groupId: null,
      name: 'Kothe',
      kind: 'material',
      category: 'zelt',
      isArchived: false,
      quantity: 2,
      note: 'Mit Gestänge',
      position: 0,
      revision: 1,
      createdAt: '2026-12-01T10:00:00.000000',
      updatedAt: '2026-12-01T10:00:00.000000',
    }],
    organizationMembers: [{
      id: '101',
      firstName: 'Lea',
      lastName: 'Muster',
      displayName: 'Lea Muster',
      email: 'lea@example.org',
      avatarKey: null,
    }],
    ...extra,
  }
}

function deferred() {
  let resolve, reject
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail })
  return { promise, resolve, reject }
}

test('BIGINT decimal-string paths preserve exact precision and reject invalid IDs', () => {
  assert.equal(isPositiveBigIntId(ORG_B), true)
  assert.equal(isPositiveBigIntId(9007199254740993), false)
  assert.equal(actionsBasePath(ORG_B), `/api/organizations/${ORG_B}/actions`)
  assert.equal(actionDetailPath(ORG_A, ACTION_1), `/api/organizations/${ORG_A}/actions/${ACTION_1}`)
  assert.equal(actionAttachmentPath(ORG_A, ACTION_1, '501'), `/api/organizations/${ORG_A}/actions/${ACTION_1}/attachments/501`)

  for (const invalid of ['', '0', '-1', '01', '1/2', '18446744073709551616', 'abc', 10]) {
    assert.throws(() => actionsBasePath(invalid))
  }
})

test('mapActionList maps exact BIGINT IDs and converts to ActionItem', () => {
  const list = mapActionList([actionSummary(ORG_A)], ORG_A)
  assert.equal(list.length, 1)
  assert.equal(list[0].id, ACTION_1)
  assert.equal(list[0].organizationId, ORG_A)

  const item = toActionItem(list[0])
  assert.equal(item.id, ACTION_1)
  assert.equal(item.location, 'Zeltplatz Fuchsbau')
  assert.equal(item.participantsLabel, '40 TN · 8 H')
})

test('mapActionList rejects cross-org records, duplicate IDs, and numeric BIGINTs', () => {
  assert.throws(() => mapActionList([actionSummary(ORG_B)], ORG_A))
  assert.throws(() => mapActionList([actionSummary(ORG_A), actionSummary(ORG_A)], ORG_A))
  assert.throws(() => mapActionList([actionSummary(10)], '10'))
})

test('mapActionDetail rejects cross-org and cross-action nested entities', () => {
  const valid = mapActionDetail(actionDetail(ORG_A, ACTION_1), ORG_A, ACTION_1)
  assert.equal(valid.workgroups.length, 1)
  assert.equal(valid.materialItems[0].materialId, 12)

  assert.throws(() => mapActionDetail(actionDetail(ORG_A, ACTION_1, {
    workgroups: [{ ...actionDetail().workgroups[0], organizationId: ORG_B }],
  }), ORG_A, ACTION_1))

  assert.throws(() => mapActionDetail(actionDetail(ORG_A, ACTION_1, {
    tasks: [{ ...actionDetail().tasks[0], actionId: ACTION_2 }],
  }), ORG_A, ACTION_1))

  assert.throws(() => mapActionDetail(actionDetail(ORG_A, ACTION_1, {
    notes: [{ ...actionDetail().notes[0], organizationId: ORG_B }],
  }), ORG_A, ACTION_1))

  assert.throws(() => mapActionDetail(actionDetail(ORG_A, ACTION_1, {
    attachments: [{ ...actionDetail().attachments[0], actionId: ACTION_2 }],
  }), ORG_A, ACTION_1))

  assert.throws(() => mapActionDetail(actionDetail(ORG_A, ACTION_1, {
    materialItems: [{ ...actionDetail().materialItems[0], groupId: 5 }],
  }), ORG_A, ACTION_1))
})

test('validation rejects invalid ISO dates, ranges, revisions, and unsafe attachments', () => {
  assert.equal(isValidIsoDate('2028-02-29'), true)
  assert.equal(isValidIsoDate('2027-02-29'), false)
  assert.equal(isValidIsoDate('2027-04-31'), false)

  const base = {
    title: 'Pfingstlager',
    startDate: '2027-05-14',
    endDate: '2027-05-17',
    scope: 'Stamm',
    icon: 'trees',
    color: 'mint',
  }
  assert.equal(validateActionWritePayload(base, false), null)
  assert.match(validateActionWritePayload({ ...base, title: '  ' }, false), /Aktionsnamen/)
  assert.match(validateActionWritePayload({ ...base, endDate: '2027-05-13' }, false), /Enddatum/)
  assert.match(validateActionWritePayload({ ...base, startDate: '2027-02-30' }, false), /Startdatum/)
  assert.match(validateActionWritePayload({ ...base, color: 'neon' }, false), /Aktionsfarbe/)
  assert.match(validateActionWritePayload(base, true), /Versionsnummer/)
  assert.equal(validateActionWritePayload({ ...base, revision: 2 }, true), null)

  assert.equal(validateActionAttachmentFile({ name: 'plan.pdf', type: 'application/pdf', size: 1024 }), null)
  assert.match(validateActionAttachmentFile({ name: 'xss.html', type: 'text/html', size: 100 }), /Dateityp/)
  assert.match(validateActionAttachmentFile({ name: 'icon.svg', type: 'image/svg+xml', size: 100 }), /Dateityp/)
  assert.match(validateActionAttachmentFile({ name: 'empty.pdf', type: 'application/pdf', size: 0 }), /Leere/)
  assert.match(
    validateActionAttachmentFile({ name: 'huge.pdf', type: 'application/pdf', size: MAX_ACTION_ATTACHMENT_BYTES + 1 }),
    /5 MB/,
  )
})

test('buildPreselectedMonthDates builds valid ISO dates including leap year and rollover', () => {
  assert.deepEqual({ ...buildPreselectedMonthDates(2027, 4) }, { startDate: '2027-05-01', endDate: '2027-05-01' })
  assert.deepEqual({ ...buildPreselectedMonthDates(2027, 11, 3) }, { startDate: '2027-12-01', endDate: '2027-12-03' })
  assert.deepEqual({ ...buildPreselectedMonthDates(2028, 1, 29) }, { startDate: '2028-02-01', endDate: '2028-02-29' })
  assert.deepEqual({ ...buildPreselectedMonthDates(2027, 11, 35) }, { startDate: '2027-12-01', endDate: '2028-01-04' })
})

test('list read session cancels stale requests and ignores late responses across org switches', async () => {
  let context = { userId: '1', organizationId: ORG_A }
  const states = []
  const requests = []
  const session = createActionListReadSession(
    () => context,
    (orgId, signal) => {
      const d = deferred()
      requests.push({ ...d, orgId, signal })
      return d.promise
    },
    state => states.push(state),
  )

  const first = session.load()
  context = { userId: '1', organizationId: ORG_B }
  const second = session.load()

  assert.equal(requests[0].signal.aborted, true)
  requests[1].resolve([actionSummary(ORG_B, { title: 'Neu' })])
  await second
  requests[0].resolve([actionSummary(ORG_A, { title: 'Alt' })])
  await first

  assert.equal(states.at(-1).status, 'ready')
  assert.equal(states.at(-1).items[0].title, 'Neu')

  // 403 clears previous items
  const third = session.load()
  assert.equal(states.at(-1).items.length, 0)
  requests[2].reject({ statusCode: 403 })
  await third
  assert.equal(states.at(-1).status, 'error')
  assert.equal(states.at(-1).items.length, 0)
})

test('detail read session aborts on invalidate and ignores late response', async () => {
  const context = { userId: '1', organizationId: ORG_A, actionId: ACTION_1 }
  const states = []
  const requests = []
  const session = createActionDetailReadSession(
    () => context,
    (orgId, actionId, signal) => {
      const d = deferred()
      requests.push({ ...d, orgId, actionId, signal })
      return d.promise
    },
    state => states.push(state),
  )

  const pending = session.load()
  session.invalidate()
  assert.equal(requests[0].signal.aborted, true)
  requests[0].resolve(actionDetail(ORG_A, ACTION_1))
  await pending

  assert.equal(states.at(-1).status, 'idle')
  assert.equal(states.at(-1).item, null)
})

test('stickers are mapped, normalized, validated, and preserve action detail fields on save', () => {
  const rawStickers = [
    { id: 'st-2', emoji: '🔥', x: 72.3456, y: 18.9876, rotate: 12.345, scale: 1.1234, z: 9 },
    { id: 'st-1', emoji: 'custom:epic', x: 24.5, y: 65.2, rotate: -8.5, scale: 0.95, z: 2 },
  ]
  const list = mapActionList([actionSummary(ORG_A, { stickers: rawStickers })], ORG_A)
  const item = toActionItem(list[0])
  assert.equal(item.stickers.length, 2)
  assert.equal(item.stickers[0].id, 'st-2')

  const normalized = JSON.parse(JSON.stringify(normalizeActionStickersForApi(rawStickers)))
  assert.deepEqual(normalized, [
    { id: 'st-1', emoji: 'custom:epic', x: 24.5, y: 65.2, rotate: -8.5, scale: 0.95, z: 0 },
    { id: 'st-2', emoji: '🔥', x: 72.35, y: 18.99, rotate: 12.35, scale: 1.123, z: 1 },
  ])
  assert.equal(validateActionStickers(normalized), null)

  // Validation mirrors backend limits
  assert.match(validateActionStickers(Array.from({ length: MAX_ACTION_STICKERS + 1 }, (_, i) => ({
    id: `s-${i}`,
    emoji: '🔥',
    x: 50,
    y: 50,
    rotate: 0,
    scale: 1,
    z: i,
  }))), /Maximal 32 Sticker/)
  assert.match(validateActionStickers([
    { id: 'dup', emoji: '🔥', x: 50, y: 50, rotate: 0, scale: 1, z: 0 },
    { id: 'dup', emoji: '✨', x: 60, y: 60, rotate: 0, scale: 1, z: 1 },
  ]), /Doppelte/)
  assert.match(validateActionStickers([
    { id: 'bad', emoji: '🔥', x: 150, y: 50, rotate: 0, scale: 1, z: 0 },
  ]), /Position/)

  // Payload preserves participantMembers, revision, and all other action fields
  const detail = mapActionDetail(actionDetail(ORG_A, ACTION_1, { revision: 4 }), ORG_A, ACTION_1)
  const payload = buildActionStickersUpdatePayload(detail, rawStickers)
  assert.equal(payload.revision, 4)
  assert.equal(payload.title, detail.title)
  assert.equal(payload.locationName, detail.locationName)
  assert.equal(payload.participantsCount, detail.participantsCount)
  assert.equal(payload.helpersCount, detail.helpersCount)
  assert.equal(payload.participantMembers.length, 1)
  assert.equal(payload.participantMembers[0].userId, '101')
  assert.equal(payload.icon, detail.icon)
  assert.equal(payload.color, detail.color)
  assert.equal(payload.stickers.length, 2)
  assert.equal(payload.stickers[0].z, 0)
  assert.equal(validateActionWritePayload(payload, true), null)

  // Explicit appearance overrides icon and color while preserving other fields
  const styledPayload = buildActionStickersUpdatePayload(detail, rawStickers, {
    icon: 'flame',
    color: 'mint',
  })
  assert.equal(styledPayload.icon, 'flame')
  assert.equal(styledPayload.color, 'mint')
  assert.equal(styledPayload.revision, 4)
  assert.equal(styledPayload.title, detail.title)
  assert.equal(styledPayload.stickers.length, 2)
  assert.equal(validateActionWritePayload(styledPayload, true), null)
})


test('all action card backgrounds match the API and database allowlists', () => {
  const colors = ['indigo', 'mint', 'amber', 'yellow', 'blue', 'rose', 'cosmos', 'ember', 'holo']
  const backend = readFileSync(new URL('../backend/DTOs/Action/ActionDtos.cs', import.meta.url), 'utf8')
  const migration = readFileSync(new URL('../backend/sql/migrations/024_action_card_colors.sql', import.meta.url), 'utf8')
  const backendColors = [...backend.match(/AllowedColors = [^]*?\{([^]*?)\};/)[1].matchAll(/"([^"]+)"/g)].map(match => match[1])
  const databaseColors = [...migration.match(/color IN \(([^)]+)\)/)[1].matchAll(/'([^']+)'/g)].map(match => match[1])
  assert.deepEqual(backendColors, colors)
  assert.deepEqual(databaseColors, colors)
  assert.deepEqual(Array.from(module.exports.ACTION_API_COLORS), colors)
  for (const color of colors) {
    const detail = mapActionDetail(actionDetail(), ORG_A, ACTION_1)
    for (const stickers of [[], [{ id: 'st-1', emoji: '🔥', x: 25, y: 25, rotate: 0, scale: 1, z: 0 }]]) {
      const payload = buildActionStickersUpdatePayload(detail, stickers, { color })
      assert.equal(payload.color, color)
      assert.equal(validateActionWritePayload(payload, true), null)
      assert.equal(mapActionList([actionSummary(ORG_A, { color, stickers })], ORG_A)[0].color, color)
    }
  }
})

test('toActionSummary keeps the assignment so a saved action stays on the dashboard', () => {
  const detail = { ...actionSummary(), isAssigned: true, workgroups: [], tasks: [] }
  const summary = toActionSummary(detail)
  assert.equal(summary.isAssigned, true)
  assert.equal(toActionItem(summary).isAssigned, true)
  assert.equal('workgroups' in summary, false)
})

test('modules are read strictly and only sent when they were changed', () => {
  const detail = mapActionDetail(actionDetail(ORG_A, ACTION_1, { modules: ['planner'] }), ORG_A, ACTION_1)
  assert.deepEqual(Array.from(detail.modules), ['planner'])
  assert.deepEqual(Array.from(toActionSummary(detail).modules), ['planner'])
  assert.equal(mapActionList([actionSummary(ORG_A, { modules: [] })], ORG_A)[0].modules.length, 0)
  for (const modules of [undefined, null, 'planner', ['teilnehmer'], [1]])
    assert.throws(() => mapActionList([actionSummary(ORG_A, { modules })], ORG_A))
  assert.equal('modules' in buildActionStickersUpdatePayload(detail, []), false)
})

test('module keys map to tabs, the participants tab is not a module', () => {
  const target = { exports: {} }
  const source = readFileSync(new URL('../app/lib/actionModules.ts', import.meta.url), 'utf8')
  runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { module: target, exports: target.exports })
  const { moduleKeysToTabValues, tabValueToModuleKey } = target.exports
  assert.deepEqual(Array.from(moduleKeysToTabValues(['material', 'planner'])), ['calendar', 'materiallist'])
  assert.equal(moduleKeysToTabValues([]).length, 0)
  assert.equal(tabValueToModuleKey('shoppinglist'), 'shopping')
  assert.equal(tabValueToModuleKey('teilnehmer'), null)
  assert.equal(tabValueToModuleKey('overview'), null)
})

test('all action scopes match the API and database allowlists', () => {
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
  const values = (source, pattern) => [...source.match(pattern)[1].matchAll(/['"]([^'"]+)['"]/g)].map(match => match[1])
  const scopes = values(read('../app/lib/actionsData.ts'), /ACTION_SCOPES = \[([^\]]+)\]/)

  assert.ok(scopes.includes('Bundeslager/-aktion'))
  assert.deepEqual(values(read('../app/lib/actionsApiModel.ts'), /ACTION_API_SCOPES = \[([^\]]+)\]/), scopes)
  assert.deepEqual(values(read('../backend/DTOs/Action/ActionDtos.cs'), /AllowedScopes[^{]*\{([^}]+)\}/), scopes)
  assert.deepEqual(values(read('../backend/sql/migrations/049_action_scope_federal.sql'), /scope IN \(([^)]+)\)/), scopes)
})
