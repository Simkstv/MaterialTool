import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const read = path => readFileSync(new URL(`../app/${path}`, import.meta.url), 'utf8')

let created = []
let revoked = []
const fakeUrl = {
  createObjectURL: (file) => {
    created.push(file.name)
    return `blob:${created.length}`
  },
  revokeObjectURL: url => revoked.push(url),
}
let compress = async file => file

function load(path, modules = {}) {
  const module = { exports: {} }
  const { outputText } = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  runInNewContext(outputText, { module, exports: module.exports, require: name => modules[name], URL: fakeUrl })
  return module.exports
}

const {
  addOwnRevision,
  attachmentFileError,
  attachmentLinkError,
  preparePendingFiles,
  releaseAttachmentUrls,
  uploadPendingAttachments,
} = load('lib/plannerPendingAttachments.ts', {
  '@/lib/actionsApiModel': load('lib/actionsApiModel.ts'),
  '@/lib/actionPlannerModel': load('lib/actionPlannerModel.ts'),
  '@/lib/format': load('lib/format.ts'),
  '@/lib/imageCompression': {
    compressImageToWebP: file => compress(file),
    IMAGE_COMPRESSION_PRESETS: { attachment: {} },
  },
})

const MB = 1024 * 1024
const file = (name, type = 'application/pdf', size = 10) => ({ name, type, size })
const plain = value => JSON.parse(JSON.stringify(value))

beforeEach(() => {
  created = []
  revoked = []
  compress = async value => value
})

test('Dateien werden vor dem Anlegen auf Größe, Typ und Inhalt geprüft', () => {
  assert.equal(attachmentFileError(file('plan.pdf')), null)
  assert.equal(attachmentFileError(file('plan.pdf', 'application/pdf', 5 * MB)), null)
  assert.match(attachmentFileError(file('plan.pdf', 'application/pdf', 5 * MB + 1)), /5 MB/)
  assert.match(attachmentFileError(file('leer.pdf', 'application/pdf', 0)), /Leere Dateien/)
  for (const [name, type] of [['seite.html', 'text/html'], ['bild.svg', 'image/svg+xml'], ['a.exe', '']]) {
    assert.match(attachmentFileError(file(name, type)), /nicht erlaubt/)
  }
  // Der Browser kennt den Typ nicht immer, der Server leitet ihn dann aus der Endung ab.
  assert.equal(attachmentFileError(file('notiz.md', '')), null)
  assert.equal(attachmentFileError(file('liste.xlsx', 'application/octet-stream')), null)
})

test('Links werden wie im Backend geprüft', () => {
  assert.equal(attachmentLinkError({ name: 'Plan', url: 'https://example.org' }), null)
  assert.match(attachmentLinkError({ name: 'Plan', url: 'javascript:alert(1)' }), /http/)
  assert.match(attachmentLinkError({ name: 'Plan', url: `https://example.org/${'a'.repeat(2000)}` }), /2000/)
  assert.match(attachmentLinkError({ name: 'a'.repeat(256), url: 'https://example.org' }), /255/)
})

test('Ausstehende Dateien behalten die Datei, abgelehnte erzeugen keine Objekt-URL', async () => {
  const ok = file('plan.pdf')
  const { attachments, errors } = await preparePendingFiles([ok, file('x.html', 'text/html')], 'Lea', 0)
  assert.equal(attachments.length, 1)
  assert.equal(attachments[0].file, ok)
  assert.equal(attachments[0].pending, true)
  assert.equal(attachments[0].ext, 'pdf')
  assert.equal(errors.length, 1)
  assert.match(errors[0], /x\.html/)
  assert.deepEqual(created, ['plan.pdf'])
})

test('Bilder zählen erst nach der Komprimierung', async () => {
  compress = async () => file('foto.webp', 'image/webp', MB)
  const big = await preparePendingFiles([file('foto.png', 'image/png', 4 * MB)], '', 0)
  assert.equal(big.attachments[0].name, 'foto.webp')
  assert.equal(big.attachments[0].sizeLabel, '1,0 MB')
})

test('Mehr als 50 Anhänge je Block werden vorab abgelehnt', async () => {
  const { attachments, errors } = await preparePendingFiles([file('a.pdf'), file('b.pdf')], '', 49)
  assert.deepEqual(plain(attachments.map(item => item.name)), ['a.pdf'])
  assert.match(errors[0], /50 Anhänge/)
})

test('Nur lokale Objekt-URLs werden freigegeben', () => {
  releaseAttachmentUrls([
    { url: 'blob:1', isObjectUrl: true },
    { url: 'https://example.org' },
  ])
  assert.deepEqual(revoked, ['blob:1'])
})

test('Teilfehler: Der Rest wird hochgeladen, ein neuer Versuch enthält nur Fehlgeschlagene', async () => {
  const items = ['a', 'b', 'c'].map(name => ({ id: name, name, pending: true, file: file(`${name}.pdf`) }))
  items.push({ id: 'd', name: 'd', pending: true, url: 'https://example.org' })
  const calls = []
  let failing = true
  let active = 0
  const upload = async (item) => {
    active += 1
    assert.equal(active, 1, 'Uploads laufen nacheinander')
    await Promise.resolve()
    active -= 1
    calls.push(item.id)
    if (item.id === 'b' && failing) return { status: 'error', error: 'Server nicht erreichbar' }
    if (item.id === 'c' && failing) throw new Error('Datei nicht lesbar')
    return { status: 'success' }
  }
  const first = await uploadPendingAttachments(items, upload)
  assert.deepEqual(calls, ['a', 'b', 'c', 'd'])
  assert.deepEqual(plain(first.failed.map(item => item.id)), ['b', 'c'])
  assert.equal(first.error, 'Server nicht erreichbar')
  assert.equal(first.aborted.length, 0)

  calls.length = 0
  failing = false
  const second = await uploadPendingAttachments(first.failed, upload)
  assert.deepEqual(calls, ['b', 'c'])
  assert.equal(second.failed.length, 0)
})

test('Nach einem Kontextwechsel wird nichts mehr hochgeladen', async () => {
  const calls = []
  const result = await uploadPendingAttachments([{ id: 'a' }, { id: 'b' }, { id: 'c' }], async (item) => {
    calls.push(item.id)
    return { status: item.id === 'b' ? 'stale' : 'success' }
  })
  assert.deepEqual(calls, ['a', 'b'])
  assert.deepEqual(plain(result.aborted.map(item => item.id)), ['b', 'c'])
  assert.equal(result.failed.length, 0)
})

test('Rückgängig bleibt nach eigenen Uploads möglich', () => {
  const commands = [
    { kind: 'create', blockId: '1', revision: 1 },
    { kind: 'batch', items: [{ kind: 'move', blockId: '1', revision: 2 }, { kind: 'move', blockId: '2', revision: 2 }] },
  ]
  addOwnRevision(commands, '1', 3)
  assert.equal(commands[0].revision, 1)
  assert.equal(commands[1].items[0].revision, 3)
  assert.equal(commands[1].items[1].revision, 2)
})

test('Anhänge gibt es beim Anlegen nur im Drawer, der Anlegeweg ist derselbe', () => {
  const [modal, drawer, planner] = ['PlanerBlockModal', 'PlanerBlockDrawer', 'ActionPlaner']
    .map(name => read(`components/aktionen/${name}.vue`))
  assert.doesNotMatch(modal, /PlanerAttachments/)
  assert.match(drawer, /<PlanerAttachments/)
  // Ein sofort laufender Watcher nutzt startAttachmentSession; erst danach angelegt, bliebe der Planer leer.
  const setup = drawer.indexOf('= usePendingPlanerAttachments(')
  assert.ok(setup > 0 && setup < drawer.indexOf('startAttachmentSession()'))
  assert.doesNotMatch(drawer, /Bitte lege den Block zuerst an/)
  // Genau ein Anlegeweg im Live-Modus, der Wiederholversuch legt keinen Block an.
  assert.equal(planner.match(/await createLiveBlock\(/g).length, 2)
  const retry = planner.match(/async function uploadPendingToBlock[\s\S]*?\n\}/)[0]
  assert.doesNotMatch(retry, /createBlock\(/)
})
