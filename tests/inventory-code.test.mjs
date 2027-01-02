import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
test('inventory migration preserves legacy numbers and reserves unique prefixes', () => {
  const sql = read('backend/sql/migrations/050_organization_inventory_codes.sql')
  assert.match(sql, /UNIQUE INDEX IF NOT EXISTS uq_organization_inventory_code/)
  assert.match(sql, /inventory_sequence BIGINT UNSIGNED NOT NULL DEFAULT 0/)
  assert.doesNotMatch(sql, /UPDATE materials/i)
})
test('new material and preset paths share the transactional allocator', () => {
  const source = read('backend/Repositories/MaterialRepository.cs')
  assert.match(source, /sequence\.ToString\("D6", CultureInfo\.InvariantCulture\)/)
  assert.match(source, /UPDATE organizations SET inventory_sequence/)
  assert.match(source, /UPDATE materials SET inventory_number = @number/)
  assert.match(source, /CreateFromPresetAsync[\s\S]*InsertMaterialAsync/)
})
