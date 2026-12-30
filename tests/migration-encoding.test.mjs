import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import test from 'node:test'

// 031 wurde ohne UTF-8-Verbindung eingespielt; 032 repariert die Folgen.
test('new migrations with non-ASCII SQL set the connection charset', async () => {
  const dir = new URL('../backend/sql/migrations/', import.meta.url)
  const files = (await readdir(dir)).filter(name => name.endsWith('.sql') && Number(name.slice(0, 3)) >= 32)
  assert.ok(files.length > 0)
  for (const name of files) {
    const sql = (await readFile(new URL(name, dir), 'utf8')).replace(/^\s*--.*$/gm, '')
    const firstNonAscii = sql.search(/[^\x00-\x7F]/)
    if (firstNonAscii < 0) continue
    const setNames = sql.search(/SET NAMES utf8mb4;/i)
    assert.ok(setNames >= 0 && setNames < firstNonAscii, `${name}: SET NAMES utf8mb4 fehlt`)
  }
})
