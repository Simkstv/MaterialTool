import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import { test } from 'node:test'
const ts = createRequire(import.meta.url)('typescript')
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('branding is shared on login, public legal pages and favicon', () => {
  const shell = read('app/components/auth/AuthShell.vue')
  assert.ok(shell.includes('showBrandLogo: false'))
  assert.ok(shell.includes('v-if="props.showBrandLogo"'))
  assert.ok(read('app/pages/auth/login.vue').includes('<AuthShell show-brand-logo>'))
  for (const page of readdirSync(new URL('../app/pages/auth/', import.meta.url)).filter(p => p.endsWith('.vue') && p !== 'login.vue'))
    assert.ok(!read('app/pages/auth/' + page).includes('show-brand-logo'), page)
  assert.ok(!read('app/components/layout/AppSidebar.vue').includes('BrandLogo'))
  assert.ok(read('app/components/legal/LegalPage.vue').includes('<BrandLogo :name="programData.name" />'))
  for (const key of ['datenschutz', 'nutzungsbedingungen', 'impressum'])
    assert.ok(read(`app/pages/rechtliches/${key}.vue`).includes(`<LegalPage document-key="${key}" />`))
  assert.ok(read('app/components/layout/AppSidebar.vue').includes('<NavStammSwitcher />'))
  assert.ok(read('app/app.vue').includes("brandingImageUrl(branding.value, 'favicon')"))
  assert.ok(read('app/app.vue').includes('|| defaultIcon'))
  assert.ok(read('app/app.vue').includes('~/assets/img/logo/vatiplani-icon.svg?url'))
})
test('branding URLs are scoped, revisioned and independently resettable', async () => {
  const calls = []
  const { outputText } = ts.transpileModule(read('app/services/platformBrandingApi.ts'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const module = { exports: {} }
  runInNewContext(outputText, { module, exports: module.exports, $fetch: async (url, opts) => { calls.push({ url, opts }) } })
  const { defaultBranding, brandingImageUrl, platformBrandingApi } = module.exports
  assert.equal(brandingImageUrl(defaultBranding, 'login'), null)
  assert.equal(brandingImageUrl(defaultBranding, 'favicon'), null)
  const custom = { ...defaultBranding, hasLoginLogo: true, revision: 7 }
  assert.equal(brandingImageUrl(custom, 'login'), '/api/public/branding/login?v=7')
  assert.equal(brandingImageUrl(custom, 'favicon'), null)
  assert.equal(brandingImageUrl({ ...custom, hasFavicon: true }, 'favicon'), '/api/public/branding/favicon?v=7')
  const body = { changeLogin: true, loginSvg: null, changeFavicon: false, faviconSvg: null, expectedRevision: 7 }
  await platformBrandingApi.update(body)
  assert.equal(calls[0].url, '/api/platform/content/branding')
  assert.equal(calls[0].opts.method, 'PUT')
  assert.equal(calls[0].opts.body, body)
})
test('branding uses persistent protected updates and passive SVG validation', () => {
  const repository = read('backend/Repositories/UserRepository.PlatformBranding.cs')
  for (const fragment of ['RequirePlatformSettingsPermission', 'RequirePlatformContentWriteAsync', 'RequireContentRevision', 'AuditPlatformContentAsync', 'UPDATE platform_branding'])
    assert.ok(repository.includes(fragment), fragment)
  const validator = read('backend/services/PlatformSvg.cs')
  assert.ok(validator.includes('DtdProcessing.Prohibit'))
  assert.ok(validator.includes('!Elements.Contains'))
  assert.ok(validator.includes('!Attributes.Contains'))
  const controller = read('backend/Controllers/PlatformContentController.cs')
  assert.ok(controller.includes("default-src 'none'; sandbox"))
  assert.ok(controller.includes('image/svg+xml'))
  assert.ok(read('backend/sql/migrations/043_platform_branding.sql').includes('CREATE TABLE IF NOT EXISTS platform_branding'))
  assert.ok(read('app/components/administration/BrandingForm.vue').includes('accept=".svg,image/svg+xml"'))
})

test('unsaved branding previews use protected server validation without persistence', async () => {
  const calls = []
  const { outputText } = ts.transpileModule(read('app/services/platformBrandingApi.ts'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const module = { exports: {} }
  runInNewContext(outputText, { module, exports: module.exports, $fetch: async (url, opts) => {
    calls.push({ url, opts })
    return { svg: 'validated' }
  } })
  const result = await module.exports.platformBrandingApi.preview('input')
  assert.equal(result.svg, 'validated')
  assert.equal(calls[0].url, '/api/platform/content/branding/preview')
  assert.equal(calls[0].opts.method, 'POST')
  assert.equal(calls[0].opts.body.svg, 'input')
  const repository = read('backend/Repositories/UserRepository.PlatformBranding.cs')
  const preview = repository.split('PreviewPlatformBrandingAsync')[1].split('UpdatePlatformBrandingAsync')[0]
  assert.ok(preview.includes('RequirePlatformContentWriteAsync'))
  assert.ok(preview.includes('PlatformSvg.Validate(svg)'))
  assert.ok(!preview.includes('UPDATE platform_branding'))
  const form = read('app/components/administration/BrandingForm.vue')
  assert.ok(form.includes('await platformBrandingApi.preview(svg)'))
  assert.ok(form.includes('pending[key] = validated.svg'))
  assert.ok(form.includes('encodeURIComponent(svg)'))
  assert.ok(!form.includes('v-html'))
  assert.ok(read('backend/Controllers/PlatformContentController.cs').includes('[HttpPost("api/platform/content/branding/preview")]'))
})
