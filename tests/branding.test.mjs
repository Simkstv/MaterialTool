import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('shared brand uses the three SVGs and preserves configurable program names', () => {
  const logo = read('app/components/common/BrandLogo.vue')
  for (const asset of ['vatiplani-icon.svg', 'vatiplani-logo-light.svg', 'vatiplani-logo-dark.svg']) {
    assert.ok(logo.includes(asset))
    assert.match(read('app/assets/img/logo/' + asset), /<svg\b/)
  }
  assert.ok(logo.includes('props.name === programData.programName'))
  assert.ok(logo.includes('dark:hidden'))
  assert.ok(logo.includes('hidden dark:block'))
  assert.ok(logo.includes('collapseInSidebar'))
  for (const page of ['auth/AuthShell.vue', 'legal/LegalPage.vue', 'layout/AppSidebar.vue'])
    assert.ok(read('app/components/' + page).includes('<BrandLogo :name="programData.name"'))
  assert.ok(read('app/components/layout/AppSidebar.vue').includes('<NavStammSwitcher />'))
})

test('browser favicon and installed app icons use valid branded assets', () => {
  assert.equal(read('public/icons/icon.svg'), read('app/assets/img/logo/vatiplani-icon.svg'))
  const manifest = JSON.parse(read('public/manifest.webmanifest'))
  for (const item of [...manifest.icons, { src: '/icons/apple-touch-icon.png', sizes: '180x180' }]) {
    const png = readFileSync(new URL('../public' + item.src, import.meta.url))
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    const [w, h] = item.sizes.split('x').map(Number)
    assert.equal(png.readUInt32BE(16), w)
    assert.equal(png.readUInt32BE(20), h)
  }
})
