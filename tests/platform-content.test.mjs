import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const ts = createRequire(import.meta.url)('typescript')
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
function load(path, globals = {}) {
  const { outputText } = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const module = { exports: {} }
  runInNewContext(outputText, { module, exports: module.exports, ...globals })
  return module.exports
}
// Prototypen aus dem VM-Kontext angleichen.
const plain = value => JSON.parse(JSON.stringify(value))

const markup = load('../app/lib/legalMarkup.ts')
const variables = { name: 'Tool **X**', version: '1', developer: 'Team' }
const parse = source => plain(markup.parseLegalMarkup(source, variables))

test('markup covers headings, lists, notices, line breaks and variables', () => {
  assert.deepEqual(parse('> Entwurf\r\n\r\n## 1. Titel\nZeile 1\nZeile 2\n- a\n- **b**\n\n{Programmname} {Unbekannt}'), [
    { type: 'notice', content: [{ type: 'text', text: 'Entwurf' }] },
    { type: 'heading', content: [{ type: 'text', text: '1. Titel' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Zeile 1' }, { type: 'break' }, { type: 'text', text: 'Zeile 2' }] },
    { type: 'list', items: [[{ type: 'text', text: 'a' }], [{ type: 'bold', text: 'b' }]] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Tool **X** {Unbekannt}' }] },
  ])
})
test('only web, mail and internal links become links', () => {
  for (const href of ['https://example.org/a?b=1', 'mailto:a@example.org', '/rechtliches/impressum'])
    assert.equal(parse(`[x](${href})`)[0].content[0].type, 'link', href)
  for (const href of ['javascript:x', 'JaVaScRiPt:x', 'data:text/html,x', '//example.org', '/\\example.org', 'https:x', 'relativ'])
    assert.deepEqual(parse(`[x](${href})`)[0].content, [{ type: 'text', text: `[x](${href})` }], href)
  assert.deepEqual(parse('<img src=x onerror=y>')[0].content, [{ type: 'text', text: '<img src=x onerror=y>' }])
})
test('open placeholders are found, links are not', () => {
  assert.deepEqual(plain(markup.findLegalPlaceholders('[Name]\n[x](https://example.org) [Ort]')), ['[Name]', '[Ort]'])
})
test('legal texts are never rendered as raw HTML', () => {
  for (const file of ['LegalText', 'LegalInlineText', 'LegalPage'])
    assert.doesNotMatch(read(`../app/components/legal/${file}.vue`), /v-html|innerHTML/)
})

const calls = []
const api = load('../app/services/platformContentApi.ts', {
  $fetch: async (url, options) => { calls.push({ url, options }) },
})
test('validation matches the backend limits', () => {
  const value = { name: 'a', description: '', version: '', developer: '' }
  assert.equal(api.validProgramData(value), true)
  assert.equal(api.validProgramData({ ...value, name: ' ' }), false)
  assert.equal(api.validProgramData({ ...value, name: 'a'.repeat(61) }), false)
  assert.equal(api.validProgramData({ ...value, version: 'a\nb' }), false)
  assert.equal(api.validLegalBody('a\r\nb\tc'), true)
  assert.equal(api.validLegalBody(' \n '), false)
  assert.equal(api.validLegalBody('a\u0000'), false)
  assert.equal(api.validLegalBody('a'.repeat(60001)), false)
  const backend = read('../backend/Repositories/UserRepository.PlatformContent.cs')
  assert.match(backend, /LegalBodyMaxLength = 60000;/)
  for (const [field, max] of Object.entries(api.programDataLimits))
    assert.match(backend, new RegExp(`Valid\\(request\\.${field}, ${max}\\)`, 'i'))
})
test('writes send the expected revision and are not retried', async () => {
  await api.platformContentApi.updateLegalDocument('impressum', ' a\r\nb ', 3)
  assert.equal(calls[0].url, '/api/platform/content/legal/impressum')
  assert.deepEqual(plain(calls[0].options.body), { body: 'a\nb', expectedRevision: 3 })
  assert.equal(calls[0].options.retry, 0)
})
test('document keys match in frontend, backend, migration and public routes', () => {
  const { legalDocumentKeys } = load('../app/lib/legalDocuments.ts')
  const backend = read('../backend/Repositories/UserRepository.PlatformContent.cs')
  const migration = read('../backend/sql/migrations/033_platform_contents.sql')
  const middleware = read('../app/middleware/access.global.ts')
  for (const key of legalDocumentKeys) {
    assert.ok(backend.includes(`"${key}"`) && migration.includes(`('${key}', '`) && middleware.includes(`/rechtliches/${key}`), key)
  }
  assert.match(migration, /nach 30 Tagen automatisch gelöscht/)
})
test('the admin notice is editable but not public', async () => {
  const { editableLegalDocumentKeys, editableLegalDocuments, legalDocumentKeys } = load('../app/lib/legalDocuments.ts')
  assert.deepEqual(plain(legalDocumentKeys), ['datenschutz', 'nutzungsbedingungen', 'impressum'])
  assert.deepEqual(plain(editableLegalDocumentKeys), [...legalDocumentKeys, 'admin-hinweis'])
  assert.equal(editableLegalDocuments['admin-hinweis'].path, null)
  assert.doesNotMatch(read('../app/middleware/access.global.ts'), /admin-hinweis/)
  await api.platformContentApi.updateLegalDocument('admin-hinweis', 'a', 1)
  assert.equal(calls.at(-1).url, '/api/platform/content/legal/admin-hinweis')
})
