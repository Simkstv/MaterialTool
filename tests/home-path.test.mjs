import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const ts = createRequire(import.meta.url)('typescript')
function load(path, imports) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8')
  const module = { exports: {} }
  runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { module, exports: module.exports, require: name => imports[name] })
  return module.exports
}
const catalog = load('../app/lib/organizationModules.ts', { '@lucide/vue': {} })
const { HOME_ROUTE, isHomeRoute, resolveHomePath } = load('../app/lib/homePath.ts', { '@/lib/organizationModules': catalog })
const home = (...allowed) => resolveHomePath(path => allowed.includes(path))

test('actions come first, then the first accessible page of the navigation', () => {
  assert.equal(home('/cookbook', '/actions'), '/actions')
  assert.equal(home('/damages', '/cookbook'), '/cookbook')
  assert.equal(home('/damages', '/material/gruppen'), '/material/gruppen')
})

test('without any accessible page the profile is the home page', () => {
  assert.equal(home(), '/user')
})

test('pages that are hidden on desktop or ask for the password never become the home page', () => {
  assert.equal(home('/scanner', '/admin'), '/user')
  assert.equal(home('/scanner', '/damages'), '/damages')
})

test('only the entry and the former dashboard count as home route', () => {
  for (const path of [HOME_ROUTE, '/dashboard', '/dashboard/', '/Dashboard']) assert.equal(isHomeRoute(path), true, path)
  for (const path of ['/actions', '/user', '/dashboard-other', '/auth/login']) assert.equal(isHomeRoute(path), false, path)
})
