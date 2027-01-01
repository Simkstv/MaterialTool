<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { Building2, ImagePlus } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { getOrganizationLogo } from '@/lib/commonVariables'

/** Ausgewähltes Bild als PNG-Data-URL, leer ohne neue Auswahl. */
const model = defineModel<string>({ default: '' })
const props = defineProps<{ id: string; label: string; logoKey?: string | null; disabled?: boolean }>()
/** `false`, solange ein Bild verarbeitet wird oder ungültig ist. */
const emit = defineEmits<{ valid: [valid: boolean] }>()

const input = ref<HTMLInputElement | null>(null)
const error = ref('')
const processing = ref(false)
const image = computed(() => model.value || getOrganizationLogo(props.logoKey))
let selection = 0

function update(next: { processing?: boolean; error?: string }) {
  processing.value = next.processing ?? false
  error.value = next.error ?? ''
  emit('valid', !processing.value && !error.value)
}
function clear() {
  selection++
  model.value = ''
  update({})
  if (input.value) input.value.value = ''
}
async function select(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  clear()
  const current = selection
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
    update({ error: 'Bitte wähle ein PNG-, JPG- oder WebP-Bild mit maximal 5 MB.' })
    return
  }
  update({ processing: true })
  let bitmap: ImageBitmap | undefined
  try {
    bitmap = await createImageBitmap(file)
    if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > 20_000_000) {
      throw new Error('Das Bild darf höchstens 20 Megapixel groß sein.')
    }
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Das Bild konnte nicht verarbeitet werden.')
    const scale = Math.min(256 / bitmap.width, 256 / bitmap.height)
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    context.drawImage(bitmap, Math.floor((256 - width) / 2), Math.floor((256 - height) / 2), width, height)
    const preview = canvas.toDataURL('image/png')
    if (!preview.startsWith('data:image/png;base64,') || preview.length > 400_022) {
      throw new Error('Das Bild konnte nicht als kompaktes PNG gespeichert werden.')
    }
    if (current !== selection) return
    model.value = preview
    update({})
  } catch (e) {
    if (current === selection) update({ error: e instanceof Error ? e.message : 'Das Bild konnte nicht geöffnet werden.' })
  } finally {
    bitmap?.close()
  }
}
onBeforeUnmount(() => { selection++ })
</script>

<template>
  <div class="flex flex-col gap-2">
    <Label :for="id">{{ label }}</Label>
    <div class="flex flex-wrap items-center gap-3">
      <div class="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-background">
        <img v-if="image" :src="image" alt="Vorschau des Organisationsbildes" class="size-full object-contain">
        <Building2 v-else class="size-8 text-muted-foreground" aria-hidden="true" />
      </div>
      <div class="flex flex-1 flex-col items-start gap-2">
        <input
          ref="input" type="file" accept="image/png,image/jpeg,image/webp" class="hidden" tabindex="-1"
          :disabled="disabled || processing" @change="select"
        >
        <Button :id="id" type="button" variant="outline" :disabled="disabled || processing" @click="input?.click()">
          <ImagePlus class="size-4" aria-hidden="true" /> {{ image ? 'Bild ändern' : 'Bild auswählen' }}
        </Button>
        <Button v-if="model || error || processing" type="button" size="sm" variant="ghost" :disabled="disabled" @click="clear">
          Auswahl zurücksetzen
        </Button>
      </div>
    </div>
    <p class="text-xs text-muted-foreground">PNG, JPG oder WebP, maximal 5 MB. Das Bild wird ohne Zuschnitt quadratisch aufbereitet.</p>
    <p v-if="processing" role="status" class="text-sm text-muted-foreground">Bild wird vorbereitet …</p>
    <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
  </div>
</template>
