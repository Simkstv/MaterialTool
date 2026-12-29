import { readFileSync, readdirSync } from 'node:fs'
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

const { PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH, isValidPassword } = load('../app/lib/passwordPolicy.ts')

test('password policy accepts 15..1024 non-whitespace characters and rejects boundaries', () => {
  assert.equal(PASSWORD_MIN_LENGTH, 15)
  assert.equal(PASSWORD_MAX_LENGTH, 1024)
  assert.equal(isValidPassword(''), false)
  assert.equal(isValidPassword(' '.repeat(15)), false)
  assert.equal(isValidPassword('a'.repeat(14)), false)
  assert.equal(isValidPassword('a'.repeat(15)), true)
  assert.equal(isValidPassword('a'.repeat(1024)), true)
  assert.equal(isValidPassword('a'.repeat(1025)), false)
})

test('frontend and backend password policy constants match', () => {
  const backend = readFileSync(new URL('../backend/services/PasswordPolicy.cs', import.meta.url), 'utf8')
  assert.match(backend, new RegExp(`MinLength\\s*=\\s*${PASSWORD_MIN_LENGTH};`))
  assert.match(backend, new RegExp(`MaxLength\\s*=\\s*${PASSWORD_MAX_LENGTH};`))
})

test('backend avatar allowlist matches shipped profile images', () => {
  const files = readdirSync(new URL('../app/assets/img/profileImgs', import.meta.url))
    .filter(name => name.endsWith('.svg'))
    .map(name => name.replace(/\.svg$/, ''))
    .sort()
  const backend = readFileSync(new URL('../backend/DTOs/Auth/AccountSettingsDtos.cs', import.meta.url), 'utf8')
  const listed = [...backend.matchAll(/"([A-Za-z]+)"/g)].map(match => match[1]).sort()
  assert.deepEqual(listed, files)
})
