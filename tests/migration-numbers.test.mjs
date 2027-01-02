import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import test from 'node:test'

// Das Deployment bricht bei Lücken und doppelten Nummern ab.
test('migrations are numbered without gaps or duplicates', async () => {
  const files = (await readdir(new URL('../backend/sql/migrations/', import.meta.url)))
    .filter(name => name.endsWith('.sql'))
    .sort()
  assert.ok(files.length > 0)
  files.forEach((name, index) => {
    const expected = String(index + 1).padStart(3, '0')
    assert.ok(name.startsWith(`${expected}_`), `Lücke oder doppelte Nummer: ${name}, erwartet ${expected}_…`)
  })
})
