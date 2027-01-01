import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const moduleObj = { exports: {} }
const { outputText, diagnostics } = ts.transpileModule(
  readFileSync(new URL('../app/lib/actionPlannerModel.ts', import.meta.url), 'utf8'),
  {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true },
    reportDiagnostics: true,
  },
)
assert.equal(diagnostics.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0)
runInNewContext(outputText, { module: moduleObj, exports: moduleObj.exports, AbortController })

const {
  actionPlannerBasePath,
  generatePlannerDays,
  isPlannerDayFilled,
  mapPlannerBlock,
  mapPlannerResponse,
  mapPlannerAvailability,
  validatePlannerBlockWrite,
  validatePlannerBlockMove,
  computePeakBookedQuantity,
  formatAvailabilityWarning,
  createPlannerReadSession,
} = moduleObj.exports

function makeBlock(extra = {}) {
  return {
    id: '101',
    organizationId: '10',
    actionId: '20',
    blockDate: '2027-05-14',
    startMinutes: 600,
    endMinutes: 720,
    title: 'Workshops',
    blockType: 'Programm',
    workgroupId: '5',
    recipeId: '77',
    recipeName: 'Bolognese',
    notesHtml: '<p>Test</p>',
    preferredCol: 0,
    revision: 1,
    createdAt: '2027-01-01T10:00:00.000000',
    updatedAt: '2027-01-01T10:00:00.000000',
    people: [{ userId: '3', name: 'Lea Hoffmann', shortName: 'Lea', initials: 'LH', avatarKey: null }],
    materials: [{ materialId: 12, name: 'Kothe', category: 'zelt', quantity: 2, totalStock: 4, isArchived: false }],
    ...extra,
  }
}

function makeResponse(extra = {}) {
  return {
    organizationId: '10',
    actionId: '20',
    dateRange: { startDate: '2027-05-14', endDate: '2027-05-16' },
    participantSummary: { participantsCount: 30, helpersCount: 5, totalPortions: 35 },
    blocks: [makeBlock()],
    ...extra,
  }
}

function deferred() {
  let resolve, reject
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail })
  return { promise, resolve, reject }
}

function sessionFixture() {
  let context = { userId: '1', organizationId: '10', actionId: '20' }
  const states = []
  const requests = []
  const session = createPlannerReadSession(
    () => context,
    (ctx, signal) => {
      const d = deferred()
      requests.push({ ...d, ctx, signal })
      return d.promise
    },
    next => states.push(next),
  )
  return {
    ...session,
    states,
    requests,
    setContext: next => { context = next },
    get state() { return states.at(-1) },
  }
}

test('actionPlannerBasePath keeps exact unsigned BIGINT strings and rejects invalid IDs', () => {
  assert.equal(
    actionPlannerBasePath('18446744073709551615', '9007199254740993'),
    '/api/organizations/18446744073709551615/actions/9007199254740993/planner',
  )
  for (const bad of ['', '0', '-1', '01', '1/2', '18446744073709551616']) {
    assert.throws(() => actionPlannerBasePath(bad, '1'))
    assert.throws(() => actionPlannerBasePath('1', bad))
  }
})

test('generatePlannerDays creates exact German day entries without DST drift and handles leap years', () => {
  const days = generatePlannerDays('2024-02-28', '2024-03-01')
  assert.equal(days.length, 3)
  assert.deepEqual([...days.map(d => d.isoDate)], ['2024-02-28', '2024-02-29', '2024-03-01'])
  assert.equal(days[0].dayNumber, 1)
  assert.equal(days[2].dayNumber, 3)

  const dstSpring = generatePlannerDays('2027-03-27', '2027-03-29')
  assert.deepEqual([...dstSpring.map(d => d.isoDate)], ['2027-03-27', '2027-03-28', '2027-03-29'])
  assert.equal(dstSpring[1].label, 'Sonntag')
  assert.equal(dstSpring[1].shortLabel, 'So')

  assert.throws(() => generatePlannerDays('2027-05-16', '2027-05-14'))
  assert.throws(() => generatePlannerDays('2027-02-30', '2027-03-01'))
  assert.throws(() => generatePlannerDays('2026-01-01', '2027-02-01'))
})

test('mapPlannerResponse maps BIGINT IDs, links, people, materials, and participant summary', () => {
  const mapped = mapPlannerResponse(makeResponse(), '10', '20')
  assert.equal(mapped.participantSummary.totalPortions, 35)
  assert.equal(mapped.blocks.length, 1)
  assert.equal(mapped.blocks[0].id, '101')
  assert.equal(mapped.blocks[0].workgroupId, '5')
  assert.equal(mapped.blocks[0].recipeId, '77')
  assert.equal(mapped.blocks[0].materials[0].quantity, 2)
  assert.equal(mapped.blocks[0].people[0].userId, '3')
})

test('mapPlannerBlock and mapPlannerResponse reject cross-org, cross-action, and invalid records', () => {
  assert.throws(() => mapPlannerBlock(makeBlock({ organizationId: '99' }), '10', '20'))
  assert.throws(() => mapPlannerBlock(makeBlock({ actionId: '99' }), '10', '20'))
  assert.throws(() => mapPlannerBlock(makeBlock({ startMinutes: 720, endMinutes: 600 }), '10', '20'))
  assert.throws(() => mapPlannerBlock(makeBlock({ blockType: 'Unbekannt' }), '10', '20'))
  assert.throws(() => mapPlannerBlock(makeBlock({ revision: 0 }), '10', '20'))
  assert.throws(() => mapPlannerBlock(makeBlock({ organizationId: 9007199254740992 }), '9007199254740992', '20'))
  assert.throws(() => mapPlannerResponse(makeResponse({ blocks: [makeBlock(), makeBlock()] }), '10', '20'))
})

test('validatePlannerBlockWrite and validatePlannerBlockMove enforce strict domain rules', () => {
  const valid = validatePlannerBlockWrite({
    blockDate: '2027-05-14',
    startMinutes: 600,
    endMinutes: 720,
    title: '  Geländespiel  ',
    blockType: 'Programm',
    workgroupId: '5',
    recipeId: null,
    notesHtml: '  ',
    preferredCol: 0,
    peopleUserIds: ['1', '2'],
    materials: [{ materialId: 12, quantity: 3 }],
  })
  assert.equal(valid.title, 'Geländespiel')
  assert.equal(valid.notesHtml, null)

  // Missing revision when required
  assert.throws(() => validatePlannerBlockWrite(valid, { requireRevision: true }))
  // start >= end
  assert.throws(() => validatePlannerBlockWrite({ ...valid, startMinutes: 720, endMinutes: 720 }))
  // material quantity <= 0
  assert.throws(() => validatePlannerBlockWrite({ ...valid, materials: [{ materialId: 12, quantity: 0 }] }))
  // duplicate material IDs
  assert.throws(() => validatePlannerBlockWrite({
    ...valid,
    materials: [{ materialId: 12, quantity: 1 }, { materialId: 12, quantity: 2 }],
  }))
  // duplicate people IDs
  assert.throws(() => validatePlannerBlockWrite({ ...valid, peopleUserIds: ['1', '1'] }))
  // invalid BIGINT workgroup ID
  assert.throws(() => validatePlannerBlockWrite({ ...valid, workgroupId: '01' }))
  // invalid move
  assert.throws(() => validatePlannerBlockMove({
    blockDate: '2027-05-14',
    startMinutes: 600,
    endMinutes: 500,
    revision: 1,
  }))
  assert.throws(() => validatePlannerBlockMove({
    blockDate: '2027-05-14',
    startMinutes: 600,
    endMinutes: 700,
    revision: 0,
  }))
})

test('computePeakBookedQuantity combines overlapping blocks and separate actions accurately', () => {
  const bookings = [
    // Current action 20: touching blocks do not double-count (3 max)
    { blockId: '1', actionId: '20', blockTitle: 'A', blockDate: '2027-05-14', startMinutes: 480, endMinutes: 600, quantity: 3, sameAction: true },
    { blockId: '2', actionId: '20', blockTitle: 'B', blockDate: '2027-05-14', startMinutes: 600, endMinutes: 720, quantity: 2, sameAction: true },
    // Current action 20 on next day: overlapping blocks sum to 4
    { blockId: '3', actionId: '20', blockTitle: 'C', blockDate: '2027-05-15', startMinutes: 600, endMinutes: 780, quantity: 2, sameAction: true },
    { blockId: '4', actionId: '20', blockTitle: 'D', blockDate: '2027-05-15', startMinutes: 660, endMinutes: 720, quantity: 2, sameAction: true },
    // Other action 30: reserves its peak concurrent usage (5) across the period
    { blockId: '5', actionId: '30', blockTitle: 'E', blockDate: '2027-05-14', startMinutes: 600, endMinutes: 720, quantity: 5, sameAction: false },
    { blockId: '6', actionId: '30', blockTitle: 'F', blockDate: '2027-05-16', startMinutes: 600, endMinutes: 720, quantity: 2, sameAction: false },
  ]
  // Peak for action 20 = 4, peak for action 30 = 5 -> total = 9
  assert.equal(computePeakBookedQuantity(bookings, '20'), 9)
})

test('formatAvailabilityWarning and mapPlannerAvailability validate cross-org data and format warnings', () => {
  const mapped = mapPlannerAvailability({
    organizationId: '10',
    actionId: '20',
    startDate: '2027-05-14',
    endDate: '2027-05-16',
    materials: [{
      materialId: 12,
      name: 'Kothe',
      category: 'zelt',
      totalStock: 4,
      bookedQuantity: 3,
      availableQuantity: 1,
      isOverbooked: false,
      isArchived: false,
      bookings: [{
        blockId: '5',
        actionId: '30',
        blockTitle: 'Pfingstlager',
        blockDate: '2027-05-15',
        startMinutes: 600,
        endMinutes: 720,
        quantity: 3,
        sameAction: false,
      }],
    }],
  }, '10', '20')

  const warning = formatAvailabilityWarning(mapped.materials[0], 2)
  assert.match(warning, /nur 1 von 4 Stück frei/)
  assert.match(warning, /1 andere Aktion/)
  assert.equal(formatAvailabilityWarning(mapped.materials[0], 1), null)

  assert.throws(() => mapPlannerAvailability({
    organizationId: '99',
    actionId: '20',
    startDate: '2027-05-14',
    endDate: '2027-05-16',
    materials: [],
  }, '10', '20'))
})

test('race-safe planner read session aborts stale requests and ignores late resolutions', async () => {
  const f = sessionFixture()
  const old = f.load()
  f.setContext({ userId: '1', organizationId: '10', actionId: '21' })
  const next = f.load()

  assert.equal(f.requests[0].signal.aborted, true)
  f.requests[1].resolve(makeResponse({ actionId: '21', blocks: [makeBlock({ actionId: '21', title: 'Neu' })] }))
  await next
  f.requests[0].resolve(makeResponse({ actionId: '20', blocks: [makeBlock({ actionId: '20', title: 'Alt' })] }))
  await old

  assert.equal(f.state.status, 'ready')
  assert.equal(f.state.data.actionId, '21')
  assert.equal(f.state.data.blocks[0].title, 'Neu')
})

test('planner read session clears state on 403 and on invalidate', async () => {
  const f = sessionFixture()
  const first = f.load()
  f.requests[0].resolve(makeResponse())
  await first
  assert.equal(f.state.data.blocks.length, 1)

  const second = f.load()
  assert.equal(f.state.data, null)
  f.requests[1].reject({ statusCode: 403 })
  await second
  assert.equal(f.state.status, 'error')
  assert.match(f.state.error, /keinen Zugriff/)

  const third = f.load()
  f.invalidate()
  assert.equal(f.requests[2].signal.aborted, true)
  f.requests[2].resolve(makeResponse())
  await third
  assert.equal(f.state.status, 'idle')
  assert.equal(f.state.data, null)
})

test('meals without a recipe and days set by hand are read from the response', () => {
  const planner = mapPlannerResponse(makeResponse({
    blocks: [makeBlock({ noRecipe: true })], dayStates: [{ date: '2027-05-14', isDone: false }],
  }), '10', '20')
  assert.equal(planner.blocks[0].noRecipe, true)
  assert.deepEqual({ ...planner.dayStates[0] }, { date: '2027-05-14', isDone: false })
  // Älterer Server ohne die neuen Felder
  const old = mapPlannerResponse(makeResponse({ blocks: [makeBlock()] }), '10', '20')
  assert.equal(old.blocks[0].noRecipe, false)
  assert.equal(old.dayStates.length, 0)
  assert.throws(() => mapPlannerResponse(makeResponse({ dayStates: [{ date: '14.05.2027', isDone: true }] }), '10', '20'))
})

test('only a meal without recipes can be marked as needing none', () => {
  const noRecipe = extra => validatePlannerBlockWrite({
    blockDate: '2027-05-14', startMinutes: 600, endMinutes: 720, title: 'Abendessen', blockType: 'Essen',
    noRecipe: true, peopleUserIds: [], materials: [], ...extra,
  }).noRecipe
  assert.equal(noRecipe(), true)
  assert.equal(noRecipe({ recipeIds: ['7'] }), false)
  assert.equal(noRecipe({ blockType: 'Programm' }), false)
  assert.equal(noRecipe({ noRecipe: undefined }), false)
})

test('a day is filled when no gap between 9 and 20 o’clock exceeds three hours', () => {
  const filled = (hours, position = {}) => isPlannerDayFilled(
    hours.map(([start, end]) => ({ startMinutes: start * 60, endMinutes: end * 60 })),
    { isFirst: false, isLast: false, ...position },
  )
  assert.equal(filled([]), false)
  assert.equal(filled([[12, 14], [17, 18]]), true)
  assert.equal(filled([[17, 18], [12, 14]]), true)
  assert.equal(filled([[12.5, 14], [17, 18]]), false)
  assert.equal(filled([[9, 16]]), false)
  assert.equal(filled([[15, 18]], { isFirst: true }), true)
  assert.equal(filled([[9, 11]], { isLast: true }), true)
  assert.equal(filled([[13, 14]], { isLast: true }), false)
  assert.equal(filled([[10, 11]], { isFirst: true, isLast: true }), false)
  assert.equal(filled([[10, 11], [18, 19]], { isFirst: true, isLast: true }), true)
})
