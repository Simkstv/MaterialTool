import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')

function load(path) {
  const { outputText, diagnostics } = ts.transpileModule(
    readFileSync(new URL(path, import.meta.url), 'utf8'),
    {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true },
      reportDiagnostics: true,
    },
  )
  assert.equal(diagnostics.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0)
  const module = { exports: {} }
  runInNewContext(outputText, {
    module,
    exports: module.exports,
    AbortController,
    URL,
    BigInt,
  })
  return module.exports
}

const model = load('../app/lib/scannerDamagesModel.ts')

const org = '18446744073709551615'
const bigId = '18446744073709551614'
const otherBigId = '9007199254740993'

const scannerMaterial = (extra = {}) => ({
  id: 12,
  organizationId: org,
  parentId: null,
  name: 'Kothe 1',
  category: 'zelt',
  location: 'Regal A1',
  quantity: 1,
  targetQuantity: 1,
  status: 'Außer Haus',
  inventoryNumber: `VP-${org}-12`,
  qrCode: 'KOT-001',
  revision: 3,
  isContainer: false,
  children: [],
  ...extra,
})

const returnDto = (extra = {}) => ({
  id: bigId,
  organizationId: org,
  materialId: 12,
  materialName: 'Kothe 1',
  inventoryNumber: `VP-${org}-12`,
  qrCode: 'KOT-001',
  actionId: otherBigId,
  previousStatus: 'Außer Haus',
  previousQuantity: 1,
  status: 'Beschädigt',
  returnedQuantity: 1,
  issueTags: ['riss_bruch'],
  note: 'Riss am Eingang',
  missingChildNames: [],
  damageReportId: otherBigId,
  photoIds: [bigId],
  returnedByUserId: '7',
  returnedByName: 'Max Mustermann',
  returnedAt: '2026-12-30T10:15:00.000000',
  revision: 1,
  correctedByReturnId: null,
  correctionReason: null,
  correctedAt: null,
  ...extra,
})

const photoDto = (damageReportId = bigId, extra = {}) => ({
  id: otherBigId,
  damageReportId,
  fileName: 'riss.webp',
  contentType: 'image/webp',
  sizeBytes: 12000,
  createdAt: '2026-12-30T10:15:00.000000',
  ...extra,
})

const damageDto = (extra = {}) => ({
  id: bigId,
  organizationId: org,
  materialId: 12,
  materialName: 'Kothe 1',
  inventoryNumber: `VP-${org}-12`,
  materialLocation: 'Regal A1',
  materialCategory: 'zelt',
  materialQuantity: 1,
  materialTargetQuantity: 1,
  materialCurrentStatus: 'Beschädigt',
  materialRevision: 4,
  returnId: otherBigId,
  actionId: otherBigId,
  reportedByUserId: '7',
  reportedByName: 'Max Mustermann',
  assignedToUserId: null,
  assignedToName: null,
  title: 'Beschädigt: Kothe 1',
  description: 'Riss am Eingang',
  materialStatus: 'Beschädigt',
  issueTags: ['riss_bruch'],
  repairStatus: 'open',
  resolutionNote: null,
  resolvedByUserId: null,
  resolvedByName: null,
  resolvedAt: null,
  revision: 1,
  createdAt: '2026-12-30T10:15:00.000000',
  updatedAt: '2026-12-30T10:15:00.000000',
  photos: [photoDto(bigId)],
  ...extra,
})

function deferred() {
  let resolve, reject
  const promise = new Promise((ok, no) => { resolve = ok; reject = no })
  return { promise, resolve, reject }
}

function makeReader(mapResponse) {
  let context = { userId: '1', organizationId: org }
  let state
  const requests = []
  const session = model.createScopedReadSession(
    () => context,
    (id, signal) => {
      const d = deferred()
      requests.push({ ...d, id, signal })
      return d.promise
    },
    mapResponse,
    next => { state = next },
  )
  return {
    ...session,
    requests,
    setContext: next => { context = next },
    get state() { return state },
  }
}

test('BIGINT paths stay exact strings and reject malformed IDs', () => {
  assert.equal(model.scannerBasePath(org), `/api/organizations/${org}/scanner`)
  assert.equal(model.damagesBasePath(org), `/api/organizations/${org}/damages`)
  assert.equal(model.damagePhotoUrl(org, bigId), `/api/organizations/${org}/damages/photos/${bigId}`)

  for (const invalid of ['0', '01', '-1', '1/2', 'abc', '18446744073709551616']) {
    assert.throws(() => model.scannerBasePath(invalid))
    assert.throws(() => model.damagesBasePath(invalid))
    assert.throws(() => model.damagePhotoUrl(org, invalid))
  }
})

test('QR normalization extracts plain codes and deep-links and rejects invalid input', () => {
  assert.equal(model.normalizeQrCode('  kot-001  '), 'KOT-001')
  assert.equal(model.normalizeQrCode('https://example.org/scanner?code=vp-1-42'), 'VP-1-42')
  assert.equal(model.normalizeQrCode('https://example.org/scanner/kis-009'), 'KIS-009')
  assert.equal(model.normalizeQrCode('https://example.org/scanner'), 'HTTPS://EXAMPLE.ORG/SCANNER')
  assert.equal(model.normalizeQrCode(''), '')
  assert.equal(model.normalizeQrCode('   '), '')
  assert.equal(model.normalizeQrCode('ABC\u0000DEF'), '')
  assert.equal(model.normalizeQrCode('X'.repeat(101)), '')
})

test('photo MIME allowlist and size cap are enforced strictly', () => {
  assert.equal(model.validateDamagePhotoMeta({ name: 'a.jpg', type: 'image/jpeg', size: 1024 }).valid, true)
  assert.equal(model.validateDamagePhotoMeta({ name: 'a.png', type: 'image/png', size: model.MAX_PHOTO_BYTES }).valid, true)
  assert.equal(model.validateDamagePhotoMeta({ name: 'a.webp', type: 'image/webp', size: 1 }).valid, true)

  for (const bad of [
    { name: 'a.svg', type: 'image/svg+xml', size: 100 },
    { name: 'a.gif', type: 'image/gif', size: 100 },
    { name: 'a.html', type: 'text/html', size: 100 },
    { name: 'a.webp', type: 'image/webp', size: 0 },
    { name: 'a.webp', type: 'image/webp', size: -5 },
    { name: 'a.webp', type: 'image/webp', size: model.MAX_PHOTO_BYTES + 1 },
  ]) {
    assert.equal(model.validateDamagePhotoMeta(bad).valid, false)
  }
})

test('DTO mappers keep BIGINT IDs exact and preserve valid nested records', () => {
  const mappedMat = model.mapScannerMaterial(
    scannerMaterial({
      isContainer: true,
      children: [scannerMaterial({ id: 13, parentId: 12, name: 'Heringe' })],
    }),
    org,
  )
  assert.equal(mappedMat.organizationId, org)
  assert.equal(mappedMat.children.length, 1)
  assert.equal(mappedMat.children[0].id, 13)

  const mappedPage = model.mapMaterialReturnPage({ organizationId: org, items: [returnDto()], nextBeforeId: otherBigId }, org)
  assert.equal(mappedPage.items[0].id, bigId)
  assert.equal(mappedPage.items[0].actionId, otherBigId)
  assert.equal(mappedPage.nextBeforeId, otherBigId)

  const mappedDamage = model.mapDamageReportPage({ organizationId: org, items: [damageDto()], nextBeforeId: null }, org)
  assert.equal(mappedDamage.items[0].id, bigId)
  assert.equal(mappedDamage.items[0].photos[0].id, otherBigId)

  const mappedResponse = model.mapCreateReturnResponse({
    returnEntry: returnDto(),
    material: scannerMaterial({ status: 'Beschädigt', revision: 4 }),
    damageReport: damageDto(),
  }, org)
  assert.equal(mappedResponse.material.revision, 4)
  assert.equal(mappedResponse.damageReport.repairStatus, 'open')
})

test('DTO mappers reject cross-organization records, duplicate IDs, and bad enums/MIMEs', () => {
  assert.throws(() => model.mapScannerMaterial(scannerMaterial({ organizationId: '2' }), org))
  assert.throws(() => model.mapScannerMaterial(scannerMaterial({
    isContainer: true,
    children: [scannerMaterial({ id: 13, parentId: 12, organizationId: '2' })],
  }), org))
  assert.throws(() => model.mapScannerMaterial(scannerMaterial({
    isContainer: true,
    children: [scannerMaterial({ id: 13, parentId: 99 })],
  }), org))
  assert.throws(() => model.mapMaterialReturn(returnDto({ organizationId: '2' }), org))
  assert.throws(() => model.mapMaterialReturn(returnDto({ status: 'In Reparatur' }), org))
  assert.throws(() => model.mapMaterialReturnPage({ organizationId: org, items: [returnDto(), returnDto()], nextBeforeId: null }, org))
  assert.throws(() => model.mapDamageReport(damageDto({ organizationId: '2' }), org))
  assert.throws(() => model.mapDamageReport(damageDto({ repairStatus: 'archived' }), org))
  assert.throws(() => model.mapDamageReport(damageDto({ photos: [photoDto('999')] }), org))
  assert.throws(() => model.mapDamageReport(damageDto({ photos: [photoDto(bigId, { contentType: 'image/svg+xml' })] }), org))
  assert.throws(() => model.mapDamageReport(damageDto({ photos: [photoDto(bigId, { sizeBytes: model.MAX_PHOTO_BYTES + 1 })] }), org))
  assert.throws(() => model.mapDamageReportPage({ organizationId: org, items: [damageDto(), damageDto()], nextBeforeId: null }, org))
})

test('damage repair status transitions enforce Damage.* permissions', () => {
  const none = { canEdit: false, canEditOwn: false, canResolve: false, canReopen: false, isOwner: false }
  const ownerEdit = { ...none, canEditOwn: true, isOwner: true }
  const editor = { ...none, canEdit: true }
  const resolver = { ...none, canResolve: true }
  const reopener = { ...none, canReopen: true }

  assert.equal(model.canTransitionRepairStatus('open', 'open', editor), false)
  assert.equal(model.canTransitionRepairStatus('open', 'in_repair', none), false)
  assert.equal(model.canTransitionRepairStatus('open', 'in_repair', ownerEdit), true)
  assert.equal(model.canTransitionRepairStatus('open', 'in_repair', { ...ownerEdit, isOwner: false }), false)
  assert.equal(model.canTransitionRepairStatus('open', 'in_repair', editor), true)
  assert.equal(model.canTransitionRepairStatus('open', 'in_repair', resolver), true)

  assert.equal(model.canTransitionRepairStatus('open', 'resolved', editor), false)
  assert.equal(model.canTransitionRepairStatus('open', 'resolved', ownerEdit), false)
  assert.equal(model.canTransitionRepairStatus('in_repair', 'resolved', resolver), true)

  assert.equal(model.canTransitionRepairStatus('resolved', 'open', resolver), false)
  assert.equal(model.canTransitionRepairStatus('resolved', 'in_repair', editor), false)
  assert.equal(model.canTransitionRepairStatus('resolved', 'open', reopener), true)
  assert.equal(model.canTransitionRepairStatus('resolved', 'in_repair', reopener), true)
})

test('stale responses are aborted and ignored after organization or account change', async () => {
  const f = makeReader(model.mapDamageReportPage)

  const first = f.load()
  f.setContext({ userId: '1', organizationId: '2' })
  const second = f.load()

  assert.equal(f.requests[0].signal.aborted, true)
  f.requests[1].resolve({ organizationId: '2', items: [], nextBeforeId: null })
  await second
  f.requests[0].resolve({ organizationId: org, items: [damageDto()], nextBeforeId: null })
  await first

  assert.equal(f.state.status, 'ready')
  assert.equal(f.state.data.organizationId, '2')
  assert.equal(f.state.data.items.length, 0)

  const third = f.load()
  f.setContext({ userId: '2', organizationId: '2' })
  const fourth = f.load()
  f.requests[3].reject({ statusCode: 403, data: { message: 'Kein Zugriff.' } })
  await fourth
  f.requests[2].resolve({ organizationId: '2', items: [], nextBeforeId: null })
  await third

  assert.equal(f.state.status, 'error')
  assert.equal(f.state.data, null)
  assert.equal(f.state.error, 'Kein Zugriff.')

  const fifth = f.load()
  f.invalidate()
  f.requests[4].resolve({ organizationId: '2', items: [], nextBeforeId: null })
  await fifth
  assert.equal(f.state.status, 'idle')
  assert.equal(f.state.data, null)
})

const scannerAction = (extra = {}) => ({
  id: otherBigId, title: 'Sommerlager', icon: 'tent', color: 'indigo', total: 15, returned: 12, ...extra,
})

test('maps open actions, known damages and the progress after a return', () => {
  const material = model.mapScannerMaterial(scannerMaterial({
    actions: [scannerAction(), scannerAction({ id: bigId, total: null, returned: null })],
    knownDamages: [{ id: bigId, materialStatus: 'Beschädigt', issueTags: ['riss_bruch'], description: 'Naht offen' }],
  }), org)
  assert.equal(material.actions[0].total, 15)
  assert.equal(material.actions[1].total, null)
  assert.equal(material.knownDamages[0].description, 'Naht offen')
  assert.equal(model.mapScannerMaterial(scannerMaterial(), org).actions.length, 0)

  assert.equal(model.openItemsText(scannerAction()), '3 offen')
  assert.equal(model.openItemsText(scannerAction({ returned: 15 })), 'Alles zurück')
  assert.equal(model.openItemsText(scannerAction({ total: null, returned: null })), '')
  assert.equal(model.returnProgressText(scannerAction({ returned: 13 })), 'Noch 2 offen')
  assert.equal(model.returnProgressText(scannerAction({ returned: 15 })), 'Sommerlager ist komplett')
  assert.equal(model.returnProgressText(scannerAction({ total: null, returned: null })), undefined)
  assert.equal(model.returnProgressText(null), undefined)
})

test('rejects action data of another organization or with impossible counts', () => {
  assert.equal(model.mapScannerActionList({ organizationId: org, items: [scannerAction()] }, org).length, 1)
  assert.throws(() => model.mapScannerActionList({ organizationId: '2', items: [] }, org))
  assert.throws(() => model.mapScannerAction(scannerAction({ returned: 16 })))
  assert.throws(() => model.mapScannerAction(scannerAction({ returned: null })))

  const items = [{ materialId: 12, name: 'Kothe 1', category: 'zelt', location: 'Regal A1' }]
  assert.equal(model.mapScannerOpenItems({ organizationId: org, actionId: bigId, items }, org, bigId)[0].name, 'Kothe 1')
  assert.throws(() => model.mapScannerOpenItems({ organizationId: org, actionId: otherBigId, items }, org, bigId))
})

test('maps the undo response and limits undo to recent, uncorrected returns', () => {
  const response = { material: scannerMaterial(), action: scannerAction({ returned: 11 }), archivedDamageReportId: bigId }
  const undone = model.mapUndoReturnResponse(response, org)
  assert.equal(undone.archivedDamageReportId, bigId)
  assert.equal(model.returnProgressText(undone.action), 'Noch 4 offen')
  assert.equal(model.mapUndoReturnResponse({ material: scannerMaterial() }, org).action, null)
  assert.throws(() => model.mapUndoReturnResponse({ ...response, archivedDamageReportId: 'x' }, org))
  assert.throws(() => model.mapUndoReturnResponse(response, '2'))

  const now = Date.parse('2026-08-01T20:00:00Z')
  const entry = (extra = {}) => ({ returnedAt: '2026-08-01T09:00:00Z', ...extra })
  assert.equal(model.isReturnUndoable(entry(), now), true)
  assert.equal(model.isReturnUndoable(entry({ returnedAt: '2026-08-01T08:00:00Z' }), now), false)
  assert.equal(model.isReturnUndoable(entry({ reportedOnly: true }), now), false)
  assert.equal(model.isReturnUndoable(entry({ correctedByReturnId: bigId }), now), false)
  assert.equal(model.isReturnUndoable(entry({ correctionReason: 'Falsch' }), now), false)
})

test('shows the reason the server gives in its problem details', () => {
  const reason = 'Rückgaben lassen sich nur 12 Stunden lang rückgängig machen.'
  assert.equal(model.scannerDamageErrorMessage({ statusCode: 409, data: { title: 'Conflict', detail: reason } }), reason)
  assert.match(model.scannerDamageErrorMessage({ statusCode: 409, data: {} }), /zwischenzeitlich geändert/)
})
