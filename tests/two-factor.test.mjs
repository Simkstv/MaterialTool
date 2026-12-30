import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')

function load(path) {
  const { outputText, diagnostics } = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true },
    reportDiagnostics: true,
  })
  assert.equal(diagnostics.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0)
  const module = { exports: {} }
  runInNewContext(outputText, { module, exports: module.exports })
  return module.exports
}

const twoFactor = load('../app/lib/twoFactor.ts')

test('TOTP validation accepts 6 ASCII digits (with optional whitespace) and rejects invalid codes', () => {
  assert.equal(twoFactor.normalizeTotpCode(' 123 456 '), '123456')
  assert.equal(twoFactor.isValidTotpCode('123456'), true)
  assert.equal(twoFactor.isValidTotpCode(' 004 219 '), true)
  assert.equal(twoFactor.isValidTotpCode('12345'), false)
  assert.equal(twoFactor.isValidTotpCode('1234567'), false)
  assert.equal(twoFactor.isValidTotpCode('12345a'), false)
  assert.equal(twoFactor.isValidTotpCode(''), false)
})

test('recovery code normalization, validation, and formatting', () => {
  assert.equal(twoFactor.normalizeRecoveryCode(' abcd-efgh-2345 '), 'ABCDEFGH2345')
  assert.equal(twoFactor.isValidRecoveryCode('ABCD-EFGH-2345'), true)
  assert.equal(twoFactor.isValidRecoveryCode('abcdefgh2345'), true)
  assert.equal(twoFactor.isValidRecoveryCode('ABCD EFGH 2345'), true)
  assert.equal(twoFactor.isValidRecoveryCode('ABCD-EFGH-234'), false)
  assert.equal(twoFactor.isValidRecoveryCode('ABCD-EFGH-23456'), false)
  assert.equal(twoFactor.isValidRecoveryCode('ABCD-EFGH-23$5'), false)
  assert.equal(twoFactor.formatRecoveryCode('abcdefgh2345'), 'ABCD-EFGH-2345')
})

test('manual entry key formatting and otpauth URI validation', () => {
  assert.equal(twoFactor.formatManualEntryKey('jbsw y3dp ehp='), 'JBSW Y3DP EHP')
  assert.equal(
    twoFactor.isValidOtpauthUri('otpauth://totp/VatiPlani:user%40example.de?secret=JBSWY3DPEHPK3PXP&issuer=VatiPlani'),
    true,
  )
  assert.equal(twoFactor.isValidOtpauthUri('https://example.com/?secret=JBSWY3DPEHPK3PXP'), false)
  assert.equal(twoFactor.isValidOtpauthUri('javascript:alert(1)'), false)
  assert.equal(twoFactor.isValidOtpauthUri('otpauth://totp/VatiPlani:user@example.de'), false)
})

test('German error mapping handles server messages and HTTP status codes', () => {
  assert.equal(
    twoFactor.twoFactorErrorMessage({ data: { message: 'Eigene Meldung' } }, 'Fallback'),
    'Eigene Meldung',
  )
  assert.equal(
    twoFactor.twoFactorErrorMessage({ data: { detail: 'ProblemDetail-Meldung' } }, 'Fallback'),
    'ProblemDetail-Meldung',
  )
  assert.match(twoFactor.twoFactorErrorMessage({ statusCode: 429 }, 'Fallback'), /Zu viele Versuche/)
  assert.match(twoFactor.twoFactorErrorMessage({ status: 404 }, 'Fallback'), /nicht verfügbar/)
  assert.match(twoFactor.twoFactorErrorMessage({ status: 501 }, 'Fallback'), /nicht verfügbar/)
  assert.match(twoFactor.twoFactorErrorMessage({ status: 409 }, 'Fallback'), /bereits aktiviert/)
  assert.match(twoFactor.twoFactorErrorMessage({ status: 401 }, 'Fallback', 'verify'), /ungültig oder abgelaufen/)
  assert.match(twoFactor.twoFactorErrorMessage({ status: 401 }, 'Fallback', 'setup'), /Sitzung ist abgelaufen/)
  assert.equal(twoFactor.twoFactorErrorMessage({}, 'Fallback-Text'), 'Fallback-Text')
})

test('frontend and backend TOTP/recovery code constants stay aligned', () => {
  const totpService = readFileSync(new URL('../backend/services/TotpService.cs', import.meta.url), 'utf8')
  assert.match(totpService, new RegExp(`Digits\\s*=\\s*${twoFactor.TOTP_CODE_LENGTH};`))
  assert.match(totpService, new RegExp(`RecoveryCodeCount\\s*=\\s*${twoFactor.RECOVERY_CODE_COUNT};`))
  assert.match(totpService, new RegExp(`RecoveryCodeGroupCount\\s*=\\s*${twoFactor.RECOVERY_CODE_GROUP_COUNT};`))
  assert.match(totpService, new RegExp(`RecoveryCodeGroupLength\\s*=\\s*${twoFactor.RECOVERY_CODE_GROUP_SIZE};`))
  assert.match(totpService, /SecretPurpose\s*=\s*"vatiplani\.totp\.secret\.v1"/)
  assert.match(totpService, /Issuer\s*=\s*"VatiPlani"/)
  assert.match(totpService, /SecretLengthBytes\s*=\s*20;/)
  assert.match(totpService, /CookieName\s*=\s*"vatiplani\.2fa_pending"/)
  assert.match(totpService, /FromMinutes\(5\)/)
  assert.match(totpService, /FixedTimeEquals/)
  assert.match(totpService, /SHA256\.HashData/)
  assert.match(totpService, /ITimeLimitedDataProtector/)
})

test('migration 011 defines user_two_factor and user_recovery_codes invariants', () => {
  const sql = readFileSync(new URL('../backend/sql/migrations/011_two_factor_auth.sql', import.meta.url), 'utf8')
  assert.match(sql, /CREATE TABLE IF NOT EXISTS user_two_factor/)
  assert.match(sql, /secret_protected\s+TEXT\s+NOT\s+NULL/)
  assert.match(sql, /is_enabled\s+BOOLEAN\s+NOT\s+NULL/)
  assert.match(sql, /enabled_at\s+DATETIME\(6\)\s+NULL/)
  assert.match(sql, /last_used_step\s+BIGINT\s+NULL/)
  assert.match(sql, /PRIMARY KEY\s*\(user_id\)/)
  assert.match(sql, /CREATE TABLE IF NOT EXISTS user_recovery_codes/)
  assert.match(sql, /code_hash\s+CHAR\(64\)\s+NOT\s+NULL/)
  assert.match(sql, /used_at\s+DATETIME\(6\)\s+NULL/)
  assert.match(sql, /UNIQUE KEY\s+\w+\s*\(user_id,\s*code_hash\)/)
  assert.equal((sql.match(/REFERENCES\s+users\(id\)\s+ON\s+DELETE\s+CASCADE/g) ?? []).length, 2)
})

test('TwoFactorController and TwoFactorRepository enforce security invariants', () => {
  const controller = readFileSync(new URL('../backend/Controllers/TwoFactorController.cs', import.meta.url), 'utf8')
  const dtos = readFileSync(new URL('../backend/DTOs/Auth/TwoFactorDtos.cs', import.meta.url), 'utf8')
  const repository = readFileSync(new URL('../backend/Repositories/TwoFactorRepository.cs', import.meta.url), 'utf8')

  assert.match(controller, /\[Route\("api\/auth\/2fa"\)\]/)
  assert.match(controller, /NoStore\s*=\s*true/)
  for (const route of ['"status"', '"setup"', '"enable"', '"disable"', '"recovery-codes/regenerate"', '"verify"']) {
    assert.match(controller, new RegExp(`\\[Http(Get|Post)\\(${route}\\)\\]`))
  }
  assert.match(controller, /\[EnableRateLimiting\("login"\)\]/)
  assert.doesNotMatch(dtos, /SecretProtected|CodeHash/)
  assert.match(repository, /last_used_step\s*<\s*@step/)
  assert.match(repository, /used_at\s+IS\s+NULL/)
  assert.match(repository, /INSERT INTO audit_logs/)
  assert.match(repository, /'user'/)
})
