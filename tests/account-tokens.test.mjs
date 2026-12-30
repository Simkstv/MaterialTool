import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')

function transpile(path) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8')
  const { outputText, diagnostics } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      strict: true,
    },
    reportDiagnostics: true,
  })
  assert.equal(diagnostics.filter(item => item.category === ts.DiagnosticCategory.Error).length, 0)
  return outputText
}

function loadModule(path, mocks = {}) {
  const module = { exports: {} }
  const code = transpile(path)
  runInNewContext(code, {
    module,
    exports: module.exports,
    require: (id) => {
      if (id in mocks) return mocks[id]
      throw new Error(`Unexpected import: ${id}`)
    },
  })
  return module.exports
}

const passwordPolicy = loadModule('../app/lib/passwordPolicy.ts')
const accountTokens = loadModule('../app/lib/accountTokens.ts', {
  '@/lib/passwordPolicy': passwordPolicy,
})

const VALID_TOKEN = 'AbCdEf0123456789_-AbCdEf0123456789_-AbCdEf0'

test('isValidEmail accepts valid addresses and rejects malformed ones', () => {
  assert.equal(accountTokens.isValidEmail('name@beispiel.de'), true)
  assert.equal(accountTokens.isValidEmail('  max.mustermann+tag@sub.example.org  '), true)
  assert.equal(accountTokens.isValidEmail(''), false)
  assert.equal(accountTokens.isValidEmail('a@b'), false)
  assert.equal(accountTokens.isValidEmail('invalid email@example.de'), false)
  assert.equal(accountTokens.isValidEmail('bad\n@example.de'), false)
  assert.equal(accountTokens.isValidEmail('missing-at.de'), false)
  assert.equal(accountTokens.isValidEmail(`${'a'.repeat(250)}@b.de`), false)
})

test('isValidActionToken enforces URL-safe base64 length and alphabet', () => {
  assert.equal(accountTokens.isValidActionToken(VALID_TOKEN), true)
  assert.equal(accountTokens.isValidActionToken(`  ${VALID_TOKEN}  `), true)
  assert.equal(accountTokens.isValidActionToken('short-token'), false)
  assert.equal(accountTokens.isValidActionToken('a'.repeat(129)), false)
  assert.equal(accountTokens.isValidActionToken(`${VALID_TOKEN}!`), false)
  assert.equal(accountTokens.isValidActionToken(`${VALID_TOKEN} ` + 'x'), false)
  assert.equal(accountTokens.isValidActionToken('a'.repeat(32) + '/'), false)
})

test('validateEmailChangeRequest checks password, email format, and unchanged email', () => {
  assert.match(accountTokens.validateEmailChangeRequest('', 'neu@beispiel.de') ?? '', /Passwort/)
  assert.match(accountTokens.validateEmailChangeRequest('secret', 'invalid') ?? '', /E-Mail/)
  assert.match(
    accountTokens.validateEmailChangeRequest('secret', 'ALT@beispiel.de', 'alt@beispiel.de') ?? '',
    /unterscheiden/,
  )
  assert.equal(
    accountTokens.validateEmailChangeRequest('secret', 'neu@beispiel.de', 'alt@beispiel.de'),
    null,
  )
})

test('validatePasswordResetConfirm enforces token format, passwordPolicy, and confirmation match', () => {
  const strongPassword = 'EinSehrLangesPasswort123'
  assert.match(accountTokens.validatePasswordResetConfirm('bad', strongPassword, strongPassword) ?? '', /ungültig/)
  assert.match(accountTokens.validatePasswordResetConfirm(VALID_TOKEN, 'short', 'short') ?? '', /15/)
  assert.match(
    accountTokens.validatePasswordResetConfirm(VALID_TOKEN, strongPassword, `${strongPassword}x`) ?? '',
    /überein/,
  )
  assert.equal(
    accountTokens.validatePasswordResetConfirm(VALID_TOKEN, strongPassword, strongPassword),
    null,
  )
})

test('mapAccountTokenError maps backend error codes, details, and HTTP statuses to German messages', () => {
  assert.match(
    accountTokens.mapAccountTokenError({ data: { errorCode: 'EMAIL_NOT_CONFIGURED' } }, 'fallback'),
    /nicht konfiguriert/,
  )
  assert.match(
    accountTokens.mapAccountTokenError({ data: { errorCode: 'INVALID_OR_EXPIRED_TOKEN' } }, 'fallback'),
    /ungültig oder abgelaufen/,
  )
  assert.match(
    accountTokens.mapAccountTokenError({ data: { errorCode: 'EMAIL_ALREADY_IN_USE' } }, 'fallback'),
    /bereits verwendet/,
  )
  assert.match(
    accountTokens.mapAccountTokenError({ statusCode: 429 }, 'fallback'),
    /Zu viele Versuche/,
  )
  assert.match(
    accountTokens.mapAccountTokenError({ statusCode: 503 }, 'fallback'),
    /nicht konfiguriert/,
  )
  assert.equal(
    accountTokens.mapAccountTokenError({ data: { detail: 'Eigene Nachricht' } }, 'fallback'),
    'Eigene Nachricht',
  )
  assert.equal(accountTokens.mapAccountTokenError({}, 'Fallback-Text'), 'Fallback-Text')
})

test('EmailSender fails closed when unconfigured and never logs raw bodies or tokens', () => {
  const src = readFileSync(new URL('../backend/services/EmailSender.cs', import.meta.url), 'utf8')
  assert.match(src, /class\s+UnconfiguredEmailSender/)
  assert.match(src, /503,\s*"EMAIL_NOT_CONFIGURED"/)
  assert.match(src, /class\s+DevelopmentEmailSender/)
  assert.match(src, /class\s+SmtpEmailSender/)
  assert.match(src, /public bool IsConfigured\s*=>/)
  // Make sure textBody is never passed to any Log* call
  const logCalls = [...src.matchAll(/Log(?:Error|Warning|Information|Debug|Trace)\s*\([^)]*\)/gs)].map(m => m[0])
  assert.ok(logCalls.length >= 2)
  for (const call of logCalls) {
    assert.doesNotMatch(call, /textBody|rawToken|Password/)
  }
})

test('AccountTokenService enforces CSPRNG tokens, SHA-256 hashing, TTLs, PasswordPolicy, and configured origin', () => {
  const src = readFileSync(new URL('../backend/services/AccountTokenService.cs', import.meta.url), 'utf8')
  assert.match(src, /RandomNumberGenerator\.GetBytes\(TokenByteLength\)/)
  assert.match(src, /TokenByteLength\s*=\s*32/)
  assert.match(src, /PasswordResetTtlMinutes\s*=\s*30/)
  assert.match(src, /EmailChangeTtlMinutes\s*=\s*60/)
  assert.match(src, /SHA256\.HashData/)
  assert.match(src, /PasswordPolicy\.IsValid/)
  assert.match(src, /NeutralPasswordResetMessage/)
  assert.doesNotMatch(src, /Request\.Headers/)
  assert.doesNotMatch(src, /"Host"/)
})

test('AccountTokenController secures endpoints with NoStore, rate limiting, and proper authorization', () => {
  const src = readFileSync(new URL('../backend/Controllers/AccountTokenController.cs', import.meta.url), 'utf8')
  assert.match(src, /\[ResponseCache\(\s*NoStore = true/)
  assert.match(src, /\[HttpPost\("email-change\/request"\)\]\s*\[Authorize\]\s*\[EnableRateLimiting\("login"\)\]/)
  assert.match(src, /\[HttpPost\("email-change\/confirm"\)\]\s*\[AllowAnonymous\]\s*\[EnableRateLimiting\("login"\)\]/)
  assert.match(src, /\[HttpPost\("password-reset\/request"\)\]\s*\[AllowAnonymous\]\s*\[EnableRateLimiting\("login"\)\]/)
  assert.match(src, /\[HttpPost\("password-reset\/confirm"\)\]\s*\[AllowAnonymous\]\s*\[EnableRateLimiting\("login"\)\]/)
})

test('migration 012_user_action_tokens.sql defines schema constraints and indexes', () => {
  const sql = readFileSync(new URL('../backend/sql/migrations/012_user_action_tokens.sql', import.meta.url), 'utf8')
  assert.match(sql, /CREATE TABLE IF NOT EXISTS user_action_tokens/)
  assert.match(sql, /token_hash\s+CHAR\(64\)\s+NOT NULL/)
  assert.match(sql, /UNIQUE KEY\s+uq_user_action_token_hash\s*\(token_hash\)/)
  assert.match(sql, /KEY\s+idx_user_action_token_user\s*\(user_id,\s*purpose,\s*used_at\)/)
  assert.match(sql, /purpose IN \('email_change',\s*'password_reset'\)/)
  assert.match(sql, /REFERENCES users\(id\)\s+ON DELETE CASCADE/)
})
