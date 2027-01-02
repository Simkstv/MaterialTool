import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'
const ts = createRequire(import.meta.url)('typescript')
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const result = ts.transpileModule(read('../app/services/masterLocationApi.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, strict: true },
  reportDiagnostics: true,
})
assert.equal(result.diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0)
const calls = []
const module = { exports: {} }
runInNewContext(result.outputText, { module, exports: module.exports,
  $fetch: async (url, options) => { calls.push({ url, options }); return {} },
})
const { masterLocationApi: api, validLocationName } = module.exports
test('location names respect persisted length and reject controls', () => {
  for (const value of ['Lager A', 'ä'.repeat(255)]) assert.equal(validLocationName(value), true)
  for (const value of ['', ' ', 'a'.repeat(256), 'a\nb', null]) assert.equal(validLocationName(value), false)
})
test('API scopes every operation and carries optimistic revisions without retrying writes', async () => {
  const org = '18446744073709551614'
  const row = { id: '18446744073709551613', name: 'Alt', revision: 3, archived: false }
  const base = '/api/organizations/' + org + '/master-data/locations'
  await api.list(org)
  await api.suggestions(org)
  await api.create(org, ' Neu ')
  await api.rename(org, row, 'Neu')
  await api.state(org, row, true)
  await api.state(org, row, false)
  assert.deepEqual(calls.map(c => c.url), [base, base+'/suggestions', base, base+'/'+row.id, base+'/'+row.id+'/state', base+'/'+row.id+'/state'])
  assert.equal(calls[2].options.body.name, 'Neu')
  assert.equal(calls[3].options.body.revision, 3)
  assert.equal(calls[4].options.body.archived, true)
  assert.equal(calls[5].options.body.archived, false)
  assert.ok(calls.every(c => c.options.retry === 0 && c.options.cache === 'no-store'))
})
test('backend source guards enforce tenant rights, revisions, non-destructive changes and audit', () => {
  const r = read('../backend/Repositories/UserRepository.MasterLocations.cs')
  const m = read('../backend/sql/migrations/026_master_data_locations.sql')
  const c = read('../backend/Controllers/MasterLocationController.cs')
  assert.match(m, /UNIQUE KEY uq_master_location_name \(organization_id, name\)/)
  assert.match(m, /FROM materials[\s\S]*?GROUP BY organization_id/)
  assert.match(r, /o\.id = @org AND o\.status = 'active' AND \{OrganizationAccess\.MayEnter\}/)
  assert.match(r, /p\.organization_id = @org/)
  assert.match(r, /"MasterData.view"/)
  for (const permission of ['create','edit','delete']) assert.ok(r.includes('"MasterData.'+permission+'"'))
  assert.match(r, /WHERE organization_id = @org AND id = @id FOR UPDATE/)
  assert.match(r, /row\.Revision != revision/)
  assert.match(r, /INSERT INTO audit_logs/)
  assert.match(r, /MasterData\.location\.archive/)
  assert.match(r, /MasterData\.location\.restore/)
  assert.doesNotMatch(r, /UPDATE materials|DELETE FROM master_data_locations/)
  assert.match(r, /"Material.view", true/)
  assert.match(c, /\[Authorize\]/)
  assert.match(read('../app/components/material/MaterialCreateModal.vue'), /MaterialLocationInput/)
  assert.match(read('../app/components/material/MaterialPresetModal.vue'), /MaterialLocationInput/)
})

test('preset administration reuses existing scoped API, revision validation and audited writes', () => {
  const ui = read('../app/components/administration/MaterialPresetCatalogPanel.vue')
  const repo = read('../backend/Repositories/MaterialPresetRepository.cs')
  assert.match(ui, /useMaterialPresets\(/)
  assert.match(ui, /validMaterialPresetCatalogWrite\(payload.value, selected.value/)
  assert.match(ui, /revision: selected.value.revision/)
  for (const right of ['view','create','edit','delete']) assert.ok(ui.includes("'Material." + right + "'"))
  assert.match(repo, /WHERE organization_id = @org AND id = @id AND archived_at IS NULL FOR UPDATE/)
  assert.match(repo, /MaterialPreset\.create/)
  assert.match(repo, /MaterialPreset\.edit/)
  assert.match(repo, /MaterialPreset\.delete/)
  assert.match(repo, /INSERT INTO audit_logs/)
})

test('ingredient administration keeps existing cookbook rights and audits both mutations', () => {
  const ui = read('../app/components/administration/IngredientCatalogPanel.vue')
  const repo = read('../backend/Repositories/CookbookRepository.cs')
  assert.match(ui, /validateCustomIngredientPayload\(draft.value\)/)
  assert.match(ui, /cookbookApi.upsertCustomIngredient/)
  assert.match(ui, /cookbookApi.deleteCustomIngredient/)
  assert.match(ui, /ticket !== generation \|\| key !== context.value/)
  assert.match(repo, /RequirePermission\(granted, \["Cookbook.create"\]\)/)
  assert.match(repo, /RequirePermission\(granted, \["Cookbook.edit"\]\)/)
  assert.match(repo, /\["Cookbook.delete"\][\s\S]*?Cookbook\.ingredient\.delete/)
  assert.match(repo, /mode == "learn"\) return previous/)
  assert.match(repo, /previous\.Id != expectedId \|\| previous\.UpdatedAt != expectedUpdatedAt/)
  assert.match(ui, /expectedUpdatedAt: row.updatedAt/)
  assert.match(repo, /DELETE FROM custom_ingredients\s+WHERE organization_id = @org AND id = @id/)
})
