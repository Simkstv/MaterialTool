import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('Notizen: Editor und Backend erlauben dieselben Tags', async () => {
  const [frontend, backend] = await Promise.all([
    read('app/lib/notesHtml.ts'),
    read('backend/services/NotesHtmlSanitizer.cs'),
  ])
  const tags = (source, pattern) => source.match(pattern)[1].match(/[a-z]+/g).sort()
  assert.deepEqual(
    tags(frontend, /ALLOWED_TAGS = \[([^\]]+)\]/),
    tags(backend, /Tags =\s*\[([^\]]+)\]/),
  )
})

test('Notizen werden beim Speichern, Lesen und Anzeigen bereinigt', async () => {
  const [dto, repository, editor] = await Promise.all([
    read('backend/DTOs/Action/ActionPlannerDtos.cs'),
    read('backend/Repositories/ActionPlannerRepository.cs'),
    read('app/components/common/RichTextEditor.vue'),
  ])
  assert.match(dto, /return NotesHtmlSanitizer\.Sanitize\(raw\)/)
  assert.match(repository, /NotesHtmlSanitizer\.Sanitize\(row\.NotesHtml\)/)
  assert.match(editor, /sanitizeNotesHtml\(modelValue\.value\)/)
  assert.doesNotMatch(editor, /v-html/)
})

test('Login und Registrierung sind je Client begrenzt', async () => {
  const [program, signup, proxy] = await Promise.all([
    read('backend/Program.cs'),
    read('backend/Controllers/AccountRequestController.cs'),
    read('server/api/[...].ts'),
  ])
  assert.match(program, /AddPolicy\("login", context => PerClient/)
  assert.match(program, /AddPolicy\("signup", context => PerClient/)
  assert.ok(program.indexOf('app.UseForwardedHeaders()') < program.indexOf('app.UseRateLimiter()'))
  assert.match(signup, /EnableRateLimiting\("signup"\)/)
  assert.match(proxy, /'x-forwarded-for': forwardedFor/)
})
