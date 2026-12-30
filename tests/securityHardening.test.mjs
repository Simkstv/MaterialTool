import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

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

test('Materialstatus einer Meldung braucht Material.edit, außer beim Zurücklegen ins Lager', async () => {
  const [model, repository, composable] = await Promise.all([
    read('app/lib/scannerDamagesModel.ts'),
    read('backend/Repositories/ScannerDamageRepository.cs'),
    read('app/composables/useMaterialReturn.ts'),
  ])
  const source = model.match(/export function canUpdateDamageMaterialStatus[\s\S]*?\n\}/)[0].replace('export ', '')
  const allowed = vm.runInNewContext(`${ts.transpile(source)}; canUpdateDamageMaterialStatus`)
  assert.equal(allowed('open', 'Defekt', true), true)
  assert.equal(allowed('open', 'Defekt', false), false)
  assert.equal(allowed('in_repair', 'In Reparatur', false), false)
  assert.equal(allowed('resolved', 'Defekt', false), false)
  assert.equal(allowed('resolved', 'Im Lager', false), true)
  assert.equal(allowed('resolved', undefined, false), true)

  const update = repository.slice(repository.indexOf('UpdateDamageStatusAsync('), repository.indexOf('ArchiveDamageAsync('))
  assert.match(update, /!returnsToStock && !HasPermission\(granted, "Material\.edit"\)/)
  assert.match(composable, /canUpdateDamageMaterialStatus\(nextRepairStatus/)
})

test('Sitzungen enden beim Abmelden und mit der Sitzungsversion', async () => {
  const [program, stamp, auth, migration] = await Promise.all([
    read('backend/Program.cs'),
    read('backend/services/SessionStemp.cs'),
    read('backend/Controllers/AuthController.cs'),
    read('backend/sql/migrations/029_revoked_sessions.sql'),
  ])
  assert.match(program, /SessionStamp\.MatchesSession\(user, stamp\)/)
  assert.match(program, /users\.IsSessionRevokedAsync\(/)
  assert.match(stamp, /user\.SessionVersion/)
  assert.match(auth, /users\.RevokeSessionAsync\(/)
  assert.match(migration, /CREATE TABLE IF NOT EXISTS revoked_sessions/)
})

test('Nuxt-eigene API-Routen verlangen eine Anmeldung', async () => {
  for (const route of ['link-title', 'location-search']) {
    const source = await read(`server/api/${route}.get.ts`)
    assert.match(source, /defineEventHandler\(async \(event\) => \{\s*await requireSession\(event\)/)
  }
})

test('Migration 028 gibt Inventurhelfer und Leser das Melderecht', async () => {
  const sql = await read('backend/sql/migrations/028_damage_create_all_roles.sql')
  assert.equal(sql.match(/IN \('Inventurhelfer', 'Leser'\)/g).length, 2)
  assert.match(sql, /INSERT IGNORE INTO role_template_permissions/)
  assert.match(sql, /INSERT IGNORE INTO role_permissions/)
})

test('Aktionen archivieren nur Ersteller und Administratoren', async () => {
  const [repository, page, modal] = await Promise.all([
    read('backend/Repositories/ActionRepository.cs'),
    read('app/pages/actions/[id].vue'),
    read('app/components/aktionen/ActionFormModal.vue'),
  ])
  const archive = repository.slice(repository.indexOf('Task ArchiveAsync('), repository.indexOf('// Workgroups & members'))
  assert.match(archive, /if \(!await CanArchiveAsync\([\s\S]*?AppException\(403[\s\S]*?UPDATE actions/)
  const rule = repository.slice(repository.indexOf('Task<bool> CanArchiveAsync('), repository.indexOf('Task LockActionRevisionAsync('))
  assert.match(rule, /created_by_user_id = @actor/)
  assert.match(rule, /'OrganizationAdmin' AND r\.is_system = 1/)
  assert.match(rule, /'PlatformAdmin' AND r\.is_system = 1/)
  assert.match(page, /:can-archive="frontendOnly \|\| detail\?\.canArchive === true"/)
  assert.match(modal, /props\.mode === 'edit' && props\.canArchive/)
})

test('Migration 030 gibt Lesern das Scanrecht', async () => {
  const sql = await read('backend/sql/migrations/030_reader_qr_scan.sql')
  assert.equal(sql.match(/permission_key = 'QRCode\.scan'/g).length, 2)
  assert.match(sql, /t\.role_key = 'Leser'/)
  assert.match(sql, /r\.role_key = 'Leser'/)
})

test('Planer-Anhänge: Obergrenze, Dateianfang und Auslieferung', async () => {
  const [repository, dto, controller] = await Promise.all([
    read('backend/Repositories/ActionPlannerRepository.cs'),
    read('backend/DTOs/Action/ActionDtos.cs'),
    read('backend/Controllers/ActionPlannerController.cs'),
  ])
  assert.equal(repository.match(/await EnsureAttachmentLimitAsync\(/g).length, 2)
  assert.match(dto, /"application\/vnd\.openxmlformats-"[\s\S]*?IsZipFile\(bytes\) \|\| IsOleFile\(bytes\)/)
  assert.match(controller, /isInline \? "inline" : "attachment"/)
})

test('Link-Titel: eigene Adressen stehen in der Konfiguration', async () => {
  const [route, config] = await Promise.all([read('server/api/link-title.get.ts'), read('nuxt.config.ts')])
  const source = route.match(/function isConfiguredHost[\s\S]*?\n\}/)[0]
  const blocked = vm.runInNewContext(`${ts.transpile(source)}; isConfiguredHost`)
  assert.equal(blocked('example.org', ['example.org']), true)
  assert.equal(blocked('api.example.org', ['example.org']), true)
  assert.equal(blocked('notexample.org', ['example.org']), false)
  assert.equal(blocked('example.org', []), false)
  assert.match(route, /blockedHosts\.includes\(ip\)/)
  assert.match(config, /linkTitleBlockedHosts: ''/)
})

test('IP-Adressen fehlgeschlagener Logins werden nach 30 Tagen gelöscht', async () => {
  const [service, repository, program] = await Promise.all([
    read('backend/services/ClientIpRetentionService.cs'),
    read('backend/Repositories/AuditLogRepository.cs'),
    read('backend/Program.cs'),
  ])
  assert.match(service, /RetentionDays = 30;/)
  assert.match(repository, /INTERVAL @days DAY/)
  assert.match(program, /AddHostedService<ClientIpRetentionService>/)
})
