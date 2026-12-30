import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')

function loadModule(path, mocks = {}) {
  const { outputText, diagnostics } = ts.transpileModule(
    readFileSync(new URL(path, import.meta.url), 'utf8'),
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
  const customRequire = (specifier) => {
    if (specifier in mocks) return mocks[specifier]
    throw new Error(`Unexpected import: ${specifier}`)
  }
  runInNewContext(outputText, { module: mod, exports: mod.exports, require: customRequire })
  return mod.exports
}

const passwordPolicy = loadModule('../app/lib/passwordPolicy.ts')
const organizationSlug = loadModule('../app/lib/organizationSlug.ts')
const accountRequests = loadModule('../app/lib/accountRequests.ts', {
  '@/lib/organizationSlug': organizationSlug,
  '@/lib/passwordPolicy': passwordPolicy,
})

const {
  ACCOUNT_REQUEST_ACCEPTED_MESSAGE,
  InvalidAccountRequestResponse,
  accountRequestActionPath,
  accountRequestErrorMessage,
  accountRequestsPath,
  organizationRequestPath,
  isOrganizationId,
  isValidEmail,
  isValidPersonName,
  isValidRejectionReason,
  mapAccountRequest,
  mapAccountRequestApproval,
  mapAccountRequestList,
  mapPlatformAccountRequestList,
  mapRegistrationOrganizations,
  validateSignupRequest,
} = accountRequests

const validPassword = 'x'.repeat(passwordPolicy.PASSWORD_MIN_LENGTH)
const hugeBigIntId = '18446744073709551615'
const overflowBigIntId = '18446744073709551616'

test('strict BIGINT decimal-string organizationId validation', () => {
  assert.equal(isOrganizationId('1'), true)
  assert.equal(isOrganizationId('9007199254740993'), true)
  assert.equal(isOrganizationId(hugeBigIntId), true)

  assert.equal(isOrganizationId(overflowBigIntId), false)
  assert.equal(isOrganizationId('0'), false)
  assert.equal(isOrganizationId('01'), false)
  assert.equal(isOrganizationId('-5'), false)
  assert.equal(isOrganizationId('don-bosco'), false)
  assert.equal(isOrganizationId(12), false)
  assert.equal(isOrganizationId(''), false)
  assert.equal(isOrganizationId(' 12 '), false)
})

test('mapRegistrationOrganizations preserves exact BIGINT string IDs and rejects invalid payloads', () => {
  const orgs = mapRegistrationOrganizations([
    { id: '9007199254740993', name: 'Stamm Nord' },
    { id: hugeBigIntId, name: 'Stamm Süd' },
  ])
  assert.deepStrictEqual(JSON.parse(JSON.stringify(orgs)), [
    { id: '9007199254740993', name: 'Stamm Nord' },
    { id: hugeBigIntId, name: 'Stamm Süd' },
  ])

  assert.throws(() => mapRegistrationOrganizations({}), InvalidAccountRequestResponse)
  assert.throws(() => mapRegistrationOrganizations([{ id: 1, name: 'Zahl' }]), InvalidAccountRequestResponse)
  assert.throws(() => mapRegistrationOrganizations([{ id: '1', name: ' ' }]), InvalidAccountRequestResponse)
  assert.throws(() => mapRegistrationOrganizations([
    { id: '10', name: 'A' },
    { id: '10', name: 'B' },
  ]), InvalidAccountRequestResponse)
})

test('validateSignupRequest reuses password policy and validates all fields', () => {
  const ok = validateSignupRequest({
    organizationId: '9007199254740993',
    firstName: ' Max ',
    lastName: ' Mustermann ',
    email: ' Max@Beispiel.DE ',
    password: validPassword,
    confirmPassword: validPassword,
  })
  assert.deepStrictEqual(JSON.parse(JSON.stringify(ok)), {
    valid: true,
    payload: {
      organizationId: '9007199254740993',
      firstName: 'Max',
      lastName: 'Mustermann',
      email: 'max@beispiel.de',
      password: validPassword,
    },
  })

  // Short password rejected via shared passwordPolicy
  assert.equal(validateSignupRequest({
    organizationId: '1',
    firstName: 'Max',
    lastName: 'Mustermann',
    email: 'max@beispiel.de',
    password: 'x'.repeat(passwordPolicy.PASSWORD_MIN_LENGTH - 1),
    confirmPassword: 'x'.repeat(passwordPolicy.PASSWORD_MIN_LENGTH - 1),
  }).valid, false)

  // Whitespace-only password rejected
  assert.equal(validateSignupRequest({
    organizationId: '1',
    firstName: 'Max',
    lastName: 'Mustermann',
    email: 'max@beispiel.de',
    password: ' '.repeat(passwordPolicy.PASSWORD_MIN_LENGTH),
    confirmPassword: ' '.repeat(passwordPolicy.PASSWORD_MIN_LENGTH),
  }).valid, false)

  // Password mismatch rejected
  assert.equal(validateSignupRequest({
    organizationId: '1',
    firstName: 'Max',
    lastName: 'Mustermann',
    email: 'max@beispiel.de',
    password: validPassword,
    confirmPassword: `${validPassword}!`,
  }).valid, false)

  // Control characters & invalid names/emails/org rejected
  assert.equal(isValidPersonName('Max\n'), false)
  assert.equal(isValidPersonName(''), false)
  assert.equal(isValidPersonName('a'.repeat(101)), false)
  assert.equal(isValidEmail('invalid-email'), false)
  assert.equal(isValidEmail('a@b'), false)
  assert.equal(isValidEmail(`${'a'.repeat(245)}@example.com`), false)
  assert.equal(isValidRejectionReason('Zu viele Zeichen'.repeat(20)), false)
  assert.equal(isValidRejectionReason('Unbekannte Mitgliedschaft'), true)
  assert.equal(validateSignupRequest({
    organizationId: 'don-bosco',
    firstName: 'Max',
    lastName: 'Mustermann',
    email: 'max@beispiel.de',
    password: validPassword,
  }).valid, false)
})

test('mapAccountRequest, list, approval, and URL path builders enforce org scope and omit password hashes', () => {
  const raw = {
    id: '42',
    organizationId: '9007199254740993',
    organizationName: 'Stamm Beispiel',
    firstName: 'Lena',
    lastName: 'Beispiel',
    email: 'lena@beispiel.de',
    status: 'pending',
    reviewedByUserId: null,
    reviewedByName: null,
    reviewedAt: null,
    rejectionReason: null,
    createdAt: '2026-12-29T12:00:00Z',
    passwordHash: 'should-never-be-exposed',
  }

  const mapped = mapAccountRequest(raw)
  assert.equal('passwordHash' in mapped, false)
  assert.equal(mapped.organizationId, '9007199254740993')

  assert.equal(mapAccountRequestList([raw], '9007199254740993').length, 1)
  assert.throws(() => mapAccountRequestList([raw], '9007199254740994'), InvalidAccountRequestResponse)

  const platformList = mapPlatformAccountRequestList([raw, { ...raw, id: '43', organizationId: '7', organizationName: 'Stamm Zwei' }])
  assert.deepEqual(Array.from(platformList, item => item.organizationName), ['Stamm Beispiel', 'Stamm Zwei'])
  assert.throws(() => mapPlatformAccountRequestList([{ ...raw, organizationName: '' }]), InvalidAccountRequestResponse)

  const approval = mapAccountRequestApproval({ request: { ...raw, status: 'approved' }, userId: '99' }, '9007199254740993')
  assert.equal(approval.userId, '99')
  assert.equal(approval.request.status, 'approved')

  assert.equal(accountRequestsPath('9007199254740993'), '/api/organizations/9007199254740993/account-requests')
  assert.equal(accountRequestActionPath('9007199254740993', '42', 'approve'), '/api/organizations/9007199254740993/account-requests/42/approve')
  assert.equal(accountRequestActionPath('9007199254740993', '42', 'reject'), '/api/organizations/9007199254740993/account-requests/42/reject')
  assert.throws(() => accountRequestsPath('abc'))
  assert.throws(() => accountRequestActionPath('1', '0', 'approve'))
})

test('accountRequestErrorMessage handles duplicates, conflicts, rate limits, and neutral copy', () => {
  assert.match(ACCOUNT_REQUEST_ACCEPTED_MESSAGE, /Wenn deine Angaben gültig sind/)
  assert.equal(
    accountRequestErrorMessage({ status: 409, data: { errorCode: 'ACCOUNT_REQUEST_NOT_PENDING' } }),
    'Diese Account-Anfrage wurde bereits bearbeitet.',
  )
  assert.equal(
    accountRequestErrorMessage({ status: 409, data: { errorCode: 'EMAIL_ALREADY_EXISTS' } }),
    'Ein Konto mit dieser E-Mail-Adresse existiert bereits.',
  )
  assert.equal(
    accountRequestErrorMessage({ status: 429 }),
    'Zu viele Versuche. Bitte warte kurz und versuche es erneut.',
  )
  assert.equal(
    accountRequestErrorMessage({ status: 403 }),
    'Du hast keine Berechtigung für diese Aktion.',
  )
  assert.equal(
    accountRequestErrorMessage(new InvalidAccountRequestResponse('Ungültige Antwort')),
    'Ungültige Antwort',
  )
})

test('requests for a new organization carry a name instead of an ID and use the platform endpoints', () => {
  const person = { firstName: 'Lena', lastName: 'Beispiel', email: 'lena@beispiel.de', password: validPassword }
  const { valid, payload } = validateSignupRequest({ ...person, newOrganizationName: '  Stamm Neu ' })
  assert.equal(valid, true)
  assert.equal(payload.newOrganizationName, 'Stamm Neu')
  assert.equal('organizationId' in payload, false)
  assert.equal(validateSignupRequest({ ...person, newOrganizationName: ' ' }).valid, false)
  assert.equal(validateSignupRequest(person).valid, false)

  const raw = {
    id: '5', organizationId: null, organizationName: 'Stamm Neu', isNewOrganization: true, ...person,
    status: 'pending', createdAt: '2026-12-30T12:00:00Z',
  }
  assert.equal(mapPlatformAccountRequestList([raw])[0].organizationId, null)
  assert.throws(() => mapAccountRequest({ ...raw, isNewOrganization: false }), InvalidAccountRequestResponse)
  assert.throws(() => mapAccountRequestList([raw], '1'), InvalidAccountRequestResponse)
  assert.throws(() => mapAccountRequestApproval({ request: raw, userId: '9' }), InvalidAccountRequestResponse)
  assert.equal(mapAccountRequestApproval({ request: { ...raw, organizationId: '8' }, userId: '9' }).request.organizationId, '8')
  assert.equal(accountRequestActionPath(null, '5', 'approve'), '/api/platform/account-requests/5/approve')
  assert.equal(organizationRequestPath('5'), '/api/platform/account-requests/5')
  assert.throws(() => organizationRequestPath('../5'))

  assert.equal(organizationSlug.suggestOrganizationSlug(' DPSG Stamm Müller & Söhne '), 'dpsg-stamm-mueller-soehne')
  assert.equal(organizationSlug.isValidOrganizationSlug('a--b'), false)
})
