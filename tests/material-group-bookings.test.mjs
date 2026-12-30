import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')

function loadTs(relativePath, mocks = {}) {
  const mod = { exports: {} }
  const { outputText, diagnostics } = ts.transpileModule(
    readFileSync(new URL(relativePath, import.meta.url), 'utf8'),
    {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true },
      reportDiagnostics: true,
    },
  )
  assert.equal(diagnostics.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0)
  runInNewContext(outputText, {
    module: mod,
    exports: mod.exports,
    AbortController,
    require(id) {
      if (id in mocks) return mocks[id]
      throw new Error(`Unexpected import: ${id}`)
    },
  })
  return mod.exports
}

const {
  materialGroupBookingsPath,
  mapGroupBookingsSnapshot,
  formatBookingDateRange,
  formatBookingMinutes,
  createGroupBookingsReadSession,
} = loadTs('../app/lib/materialGroupBookings.ts', {
  '@/lib/materialGroups': {
    materialGroupsPath: orgId => `/api/organizations/${orgId}/material-groups`,
  },
})

function validPayload(overrides = {}) {
  return {
    organizationId: '10',
    groupId: 5,
    startDate: '2026-12-30',
    endDate: '2027-03-30',
    actionsAvailable: true,
    groupBookings: [
      {
        actionId: '42',
        actionTitle: 'Winterlager',
        scope: 'Stamm',
        startDate: '2027-01-02',
        endDate: '2027-01-05',
        quantity: 2,
        note: 'Aufbau ab 10 Uhr',
      },
    ],
    itemAvailability: [
      {
        materialId: 100,
        stock: 4,
        requiredAmount: 2,
        bookedQuantity: 3,
        availableQuantity: 1,
        isShortage: true,
        bookings: [
          {
            source: 'planner',
            actionId: '42',
            actionTitle: 'Winterlager',
            blockId: '99',
            blockTitle: 'Zeltaufbau',
            sourceGroupName: null,
            startDate: '2027-01-02',
            endDate: '2027-01-02',
            startMinutes: 600,
            endMinutes: 720,
            quantity: 3,
          },
        ],
      },
    ],
    ...overrides,
  }
}

test('materialGroupBookingsPath builds exact endpoint and validates groupId', () => {
  assert.equal(materialGroupBookingsPath('10', 5), '/api/organizations/10/material-groups/5/bookings')
  assert.throws(() => materialGroupBookingsPath('10', 0))
  assert.throws(() => materialGroupBookingsPath('10', -1))
})

test('mapGroupBookingsSnapshot validates structure and rejects cross-org or cross-group responses', () => {
  const mapped = mapGroupBookingsSnapshot(validPayload(), '10', 5)
  assert.equal(mapped.groupBookings.length, 1)
  assert.equal(mapped.itemAvailability[0].isShortage, true)
  assert.throws(() => mapGroupBookingsSnapshot(validPayload({ organizationId: '20' }), '10', 5))
  assert.throws(() => mapGroupBookingsSnapshot(validPayload({ groupId: 6 }), '10', 5))
  assert.throws(() => mapGroupBookingsSnapshot(validPayload({ startDate: 'invalid' }), '10', 5))
})

test('format helpers format German dates and minute windows', () => {
  assert.equal(formatBookingDateRange('2027-01-02', '2027-01-02'), '02.01.2027')
  assert.equal(formatBookingDateRange('2027-01-02', '2027-01-05'), '02.01.2027 – 05.01.2027')
  assert.equal(formatBookingMinutes(600, 720), '10:00–12:00 Uhr')
  assert.equal(formatBookingMinutes(null, null), null)
})

test('createGroupBookingsReadSession discards stale responses on group switch', async () => {
  let ctx = { userId: '1', organizationId: '10', groupId: 5 }
  const states = []
  const calls = []
  const session = createGroupBookingsReadSession(
    () => ctx,
    (orgId, groupId, signal) => {
      let resolve, reject
      const promise = new Promise((ok, fail) => { resolve = ok; reject = fail })
      calls.push({ orgId, groupId, signal, resolve, reject })
      return promise
    },
    s => states.push(s),
  )

  const old = session.load()
  ctx = { userId: '1', organizationId: '10', groupId: 6 }
  const next = session.load()
  assert.equal(calls[0].signal.aborted, true)

  calls[1].resolve(validPayload({ groupId: 6, groupBookings: [] }))
  await next
  calls[0].resolve(validPayload({ groupId: 5 }))
  await old

  const last = states.at(-1)
  assert.equal(last.status, 'ready')
  assert.equal(last.snapshot.groupId, 6)
})
