import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const ts = createRequire(import.meta.url)('typescript')
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
function load(path, imports = {}) {
  const { outputText } = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const module = { exports: {} }
  runInNewContext(outputText, { module, exports: module.exports, require: name => imports[name] ?? {} })
  return module.exports
}
const { getAccessRule } = load('app/lib/accessMap.ts')
const {
  organizationAdministration, platformAdministration, platformOrganizationAdministration, platformOrganizationPath, resolveAdministrationLocation, visibleAdministrationTabs,
} = load('app/lib/administrationTabs.ts', { './legalDocuments': load('app/lib/legalDocuments.ts') })

const all = area => visibleAdministrationTabs(area, () => true)
const values = tabs => JSON.parse(JSON.stringify(tabs.map(tab => tab.value)))
const at = (area, query, tabs = all(area)) => {
  const found = resolveAdministrationLocation(tabs, query, area.aliases)
  return found && `${found.tab.value}/${found.section.value}`
}

test('both areas show the agreed tabs', () => {
  assert.deepEqual(values(all(organizationAdministration)),
    ['organisation', 'mitglieder', 'rollen', 'stammdaten', 'protokoll', 'zugriffe'])
  assert.deepEqual(values(all(platformAdministration)),
    ['organisationen', 'benutzer', 'anfragen', 'inhalte', 'system', 'protokoll'])
})

test('the admin notice is edited under „Inhalte“', () => {
  const contents = platformAdministration.tabs.find(tab => tab.value === 'inhalte')
  assert.equal(contents.sections.find(section => section.value === 'admin-hinweis')?.label, 'Admin-Hinweis')
  assert.equal(at(platformAdministration, { tab: 'inhalte', bereich: 'admin-hinweis' }), 'inhalte/admin-hinweis')
})

test('organization sections use organization rules, platform sections use platform rules', () => {
  const check = (area, scope) => {
    for (const { accessPath } of area.tabs.flatMap(tab => tab.sections))
      assert.equal(getAccessRule(accessPath)?.scope, scope, accessPath)
  }
  check(organizationAdministration, 'organization')
  check(platformAdministration, 'platform')
})

test('tabs without an accessible section disappear and cannot be opened by address', () => {
  const tabs = visibleAdministrationTabs(organizationAdministration, section => section.accessPath === '/admin/AuditLog')
  assert.deepEqual(values(tabs), ['protokoll'])
  assert.equal(at(organizationAdministration, { tab: 'rollen' }, tabs), 'protokoll/protokoll')
  assert.equal(at(organizationAdministration, { tab: 'anfragen' }, tabs), 'protokoll/protokoll')
  assert.equal(at(organizationAdministration, {}, []), null)
})

test('a blocked section falls back to the first accessible one of the same tab', () => {
  const tabs = visibleAdministrationTabs(organizationAdministration, section => section.value !== 'zutaten')
  assert.equal(at(organizationAdministration, { tab: 'stammdaten', bereich: 'zutaten' }, tabs), 'stammdaten/lagerorte')
  assert.equal(at(organizationAdministration, { tab: 'stammdaten', bereich: 'kategorien' }, tabs), 'stammdaten/kategorien')
  assert.equal(at(platformAdministration, { tab: ['inhalte'], bereich: 'x' }), 'organisationen/organisationen')
  assert.equal(at(organizationAdministration, { tab: 'constructor' }), 'organisation/organisation')
})

test('earlier tab values and page addresses still lead to their content', () => {
  assert.equal(at(organizationAdministration, { tab: 'uebersicht' }), 'organisation/organisation')
  assert.equal(at(organizationAdministration, { tab: 'anfragen' }), 'mitglieder/anfragen')

  const redirects = [...read('nuxt.config.ts').matchAll(/'(\/[^']+)': \{ redirect: '([^']+)' \}/g)]
  for (const area of [organizationAdministration, platformAdministration]) {
    const root = area === organizationAdministration ? '/admin' : '/toolverwaltung'
    for (const tab of area.tabs) {
      for (const path of new Set(tab.sections.map(section => section.accessPath))) {
        const target = redirects.find(([, from]) => from === path)?.[2]
        assert.ok(target?.startsWith(`${root}?`), path)
        const query = Object.fromEntries(new URL(target, 'http://x').searchParams)
        const found = resolveAdministrationLocation(all(area), query, area.aliases)
        assert.equal(found.tab.value, tab.value, path)
        assert.equal(found.section.accessPath, path)
        assert.equal(existsSync(new URL(`../app/pages${path}.vue`, import.meta.url)), false, path)
      }
    }
  }
})

test('only organization admins open „Zugriffe“, tool admins get no exception', () => {
  const tab = organizationAdministration.tabs.find(item => item.value === 'zugriffe')
  assert.equal(tab?.label, 'Zugriffe')
  assert.equal(tab.sections[0].accessPath, '/admin/AccessHistory')
  const rule = getAccessRule('/admin/AccessHistory')
  assert.equal(rule?.requiredOrganizationRole, 'OrganizationAdmin')
  assert.ok(!rule.allowPlatformAdmin)
  assert.match(read('app/pages/admin/index.vue'),
    /<OrganizationAccessHistory v-else-if="tab === 'zugriffe' && activeOrganization" :key="activeOrganization\.id"/)
})

test('the organization name stays visible in the Stammesverwaltung and phones can reach it', () => {
  assert.match(read('app/pages/admin/index.vue'), /<template #meta>\s*<OrganizationIdentity/)
  assert.match(read('app/pages/admin/index.vue'), /<OrganizationIdentity selected class="pt-3 md:hidden"/)
  assert.match(read('app/components/user/UserSettingsPanel.vue'), /openAdministration\('\/admin'\)/)
})

test('each organization has its own page in the Tool-Verwaltung', () => {
  assert.equal(platformOrganizationPath('12'), '/toolverwaltung/organisationen/12')
  assert.equal(platformOrganizationPath('../admin'), '/toolverwaltung/organisationen/..%2Fadmin')
  assert.deepEqual(values(all(platformOrganizationAdministration(true))), ['daten', 'module', 'mitglieder', 'protokoll'])
  // The backend refuses modules and members of suspended or archived organizations.
  assert.deepEqual(values(all(platformOrganizationAdministration(false))), ['daten', 'protokoll'])
  for (const tab of platformOrganizationAdministration(true).tabs)
    assert.equal(getAccessRule(tab.sections[0].accessPath)?.scope, 'platform', tab.value)
})

test('the Stammesverwaltung never picks another organization', () => {
  const members = read('app/components/user-management/UserManagementView.vue')
  assert.match(members, /props\.organization \?\? activeOrganization\.value/)
  assert.doesNotMatch(members, /route\.query|managed-org/)
  const ids = [...read('app/pages/admin/index.vue').matchAll(/:?organization(?:-id|Id)?="([^"]+)"/g)].map(match => match[1])
  assert.deepEqual([...new Set(ids)], ['activeOrganization.id'])
})

test('cancelling a guarded tab change does not ask again when the focus returns to the tab', () => {
  const page = read('app/components/administration/AdministrationPage.vue')
  assert.match(page, /tab-activation="manual"/)
  assert.match(page, /activation-mode="manual"/)
  assert.match(read('app/components/common/PageHeader.vue'), /:activation-mode="tabActivation"/)
})
