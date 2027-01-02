<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import PlatformContentForm from '@/components/administration/PlatformContentForm.vue'
import { accountApiError } from '@/services/accountApi'
import { brandingImageUrl, platformBrandingApi, type BrandingKind, type PlatformBranding } from '@/services/platformBrandingApi'
import defaultLogo from '~/assets/img/logo/vatiplani-logo-dark.svg?url'
import defaultIcon from '~/assets/img/logo/vatiplani-icon.svg?url'

const props = defineProps<{ canEdit: boolean }>()
const stored = defineModel<PlatformBranding>({ required: true })
const emit = defineEmits<{ dirty: [value: boolean] }>()
const { data: publicBranding } = useNuxtData<PlatformBranding>('platform-branding')
const fields = [
  { key: 'login', label: 'Plattformlogo', fallback: defaultLogo },
  { key: 'favicon', label: 'Tab-Icon (Favicon)', fallback: defaultIcon },
] as const
const pending = reactive<Record<BrandingKind, string | null | undefined>>({ login: undefined, favicon: undefined })
const selectedNames = reactive<Record<BrandingKind, string>>({ login: '', favicon: '' })
const errors = reactive<Record<BrandingKind, string>>({ login: '', favicon: '' })
const busy = reactive<Record<BrandingKind, boolean>>({ login: false, favicon: false })
const sequence = { login: 0, favicon: 0 }
const dirty = computed(() => fields.some(({ key }) => pending[key] !== undefined || busy[key] || !!errors[key]))
const valid = computed(() => fields.every(({ key }) => !errors[key] && !busy[key]))
watch(dirty, value => emit('dirty', value))

function preview(key: BrandingKind, fallback: string): string {
  const svg = pending[key]
  // Only render server-validated SVG as an image, never as inline markup.
  if (typeof svg === 'string') return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  return svg === null ? fallback : brandingImageUrl(stored.value, key) || fallback
}
async function select(key: BrandingKind, event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !props.canEdit) return
  const token = ++sequence[key]
  errors[key] = ''
  pending[key] = undefined
  selectedNames[key] = ''
  if (!file.name.toLowerCase().endsWith('.svg') || file.size > 128 * 1024) {
    errors[key] = 'Bitte wähle eine SVG-Datei mit maximal 128 KB.'
    busy[key] = false
    return
  }
  busy[key] = true
  try {
    const svg = await file.text()
    if (sequence[key] !== token) return
    if (!svg.trim()) throw new Error('Die SVG-Datei ist leer.')
    const validated = await platformBrandingApi.preview(svg)
    if (sequence[key] !== token) return
    if (!validated.svg) throw new Error('Die SVG-Datei konnte nicht validiert werden.')
    pending[key] = validated.svg
    selectedNames[key] = file.name
  } catch (e) {
    if (sequence[key] === token) errors[key] = accountApiError(e, 'Die SVG-Datei konnte nicht geprüft werden.')
  } finally {
    if (sequence[key] === token) busy[key] = false
  }
}
function reset(key: BrandingKind) {
  selectedNames[key] = ''
  sequence[key]++
  busy[key] = false
  errors[key] = ''
  pending[key] = brandingImageUrl(stored.value, key) ? null : undefined
}
function discard() {
  for (const { key } of fields) {
    sequence[key]++
    selectedNames[key] = ''
    pending[key] = undefined
    errors[key] = ''
    busy[key] = false
  }
}
async function save() {
  const saved = await platformBrandingApi.update({
    changeLogin: pending.login !== undefined, loginSvg: pending.login ?? null,
    changeFavicon: pending.favicon !== undefined, faviconSvg: pending.favicon ?? null,
    expectedRevision: stored.value.revision,
  })
  stored.value = saved
  publicBranding.value = saved
  discard()
}
</script>

<template>
  <Card variant="tonal">
    <CardContent>
      <PlatformContentForm class="max-w-xl" :dirty="dirty" :valid="valid" :can-edit="props.canEdit" :updated-at="stored.updatedAt" :save="save" @discard="discard">
        <p class="text-sm text-muted-foreground">Das Logo erscheint auf der Login-Seite, in der Datenschutzerklärung, den Nutzungsbedingungen und im Impressum. Das Tab-Icon wird im Browser verwendet. Organisationslogos bleiben unverändert.</p>
        <div v-for="field in fields" :key="field.key" class="flex flex-col gap-2">
          <Label :for="`branding-${field.key}`">{{ field.label }}</Label>
          <div class="flex min-h-16 items-center justify-center rounded-lg bg-primary p-3">
            <img :src="preview(field.key, field.fallback)" :alt="field.label" class="h-10 w-auto max-w-full object-contain" />
          </div>
          <input :id="`branding-${field.key}`" type="file" accept=".svg,image/svg+xml" class="block w-full text-sm" @change="select(field.key, $event)" />
          <Button type="button" variant="outline" class="w-fit" @click="reset(field.key)">Standard wiederherstellen</Button>
          <p v-if="busy[field.key]" role="status" class="text-xs text-muted-foreground">Datei wird geprüft …</p>
          <p v-else-if="pending[field.key] !== undefined" class="text-xs text-muted-foreground">{{ selectedNames[field.key] ? `${selectedNames[field.key]} ausgewählt – Vorschau noch nicht gespeichert.` : 'Standardlogo wird beim Speichern wiederhergestellt.' }}</p>
          <p v-if="errors[field.key]" role="alert" class="text-sm text-destructive">{{ errors[field.key] }}</p>
        </div>
        <p class="text-xs text-muted-foreground">SVG bis 128 KB. Exportiere Schriften als Pfade und verzichte auf eingebettete Bilder, Skripte oder externe Ressourcen. Für das Tab-Icon empfiehlt sich ein quadratisches Format.</p>
      </PlatformContentForm>
    </CardContent>
  </Card>
</template>
