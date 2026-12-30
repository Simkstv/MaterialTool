<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { validMaterialPreset, materialPresetRecordCount } from '@/lib/materialPreset'
import { AlertCircle, Layers, Loader2, X } from '@lucide/vue'
import AppModal from '@/components/common/AppModal.vue'
import MaterialLocationInput from './MaterialLocationInput.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import QuantityStepper from '@/components/common/QuantityStepper.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  INITIAL_MATERIAL_PRESETS,
  getGroupCategoryMeta,
  type MaterialSetPreset,
} from './materialGroupsConfig'

export interface MaterialPresetCreatePayload {
  preset: MaterialSetPreset
  count: number
  location: string
  createGroups: boolean
  items: Array<{
    name: string
    amount: number
    isPool?: boolean
  }>
}

const props = withDefaults(defineProps<{
  defaultLocation?: string
  presets?: MaterialSetPreset[]
  presetsLoading?: boolean
  presetsError?: string
  controlledSave?: boolean
  loading?: boolean
  allowCreateGroups?: boolean
}>(), {
  defaultLocation: 'Materialkeller / vorne',
  presets: () => INITIAL_MATERIAL_PRESETS,
  presetsLoading: false,
  presetsError: '',
  allowCreateGroups: true,
})

const open = defineModel<boolean>('open', { default: false })

const emit = defineEmits<{
  save: [payload: MaterialPresetCreatePayload]
  retryPresets: []
}>()

const selectedPresetId = ref<string>('')
const createGroups = ref(props.allowCreateGroups)
const itemAmounts = ref<Record<string, number>>({})

const activePreset = computed<MaterialSetPreset | null>(() =>
  props.presets.find(p => p.id === selectedPresetId.value) ?? null,
)

const count = ref(1)
const location = ref(props.defaultLocation)
const groupPreviewLabel = computed(() => props.controlledSave
  ? `${count.value} Container mit fortlaufenden Namen; Pool-Material bleibt separat.`
  : `Erzeugt Gruppe „${activePreset.value?.name ?? 'Set'} 1“`)
const payload = computed<MaterialPresetCreatePayload | null>(() => {
  const preset = activePreset.value
  if (!preset) return null
  return {
    preset, count: props.controlledSave ? count.value : 1,
    location: props.controlledSave ? location.value : props.defaultLocation,
    createGroups: props.allowCreateGroups ? createGroups.value : false,
    items: preset.items.map(item => ({
      name: item.name, amount: itemAmounts.value[item.id] ?? item.amount, isPool: item.isPool,
    })),
  }
})
const writePayload = computed(() => payload.value ? {
  ...payload.value, name: payload.value.preset.name, category: payload.value.preset.category,
} : null)
const canSave = computed(() =>
  !props.presetsLoading && !props.presetsError && !!writePayload.value && validMaterialPreset(writePayload.value),
)
const recordCount = computed(() => writePayload.value && canSave.value ? materialPresetRecordCount(writePayload.value) : null)

function syncAmountsFromPreset(preset: MaterialSetPreset | null) {
  const next: Record<string, number> = {}
  for (const item of preset?.items ?? []) {
    next[item.id] = item.amount
  }
  itemAmounts.value = next
}

watch(open, (isOpen) => {
  if (!isOpen) return
  selectedPresetId.value = ''
  createGroups.value = props.allowCreateGroups
  count.value = 1
  location.value = props.defaultLocation
  syncAmountsFromPreset(null)
}, { immediate: true })

watch(activePreset, (preset) => {
  syncAmountsFromPreset(preset)
})

watch(() => props.presets, (presets) => {
  if (selectedPresetId.value && !presets.some(p => p.id === selectedPresetId.value)) {
    selectedPresetId.value = ''
    syncAmountsFromPreset(null)
  }
})

function updateItemAmount(itemId: string, val: number) {
  itemAmounts.value = {
    ...itemAmounts.value,
    [itemId]: Math.max(1, val || 1),
  }
}

function handleSave() {
  if (!payload.value || !canSave.value || props.loading) return
  emit('save', payload.value)
  if (!props.controlledSave) open.value = false
}
</script>

<template>
  <AppModal
    v-model:open="open"
    title="Aus Vorlage anlegen"
    :show-header="false"
    save-label="Set anlegen"
    :disabled="!canSave"
    :loading="loading"
    size="md"
    content-class="p-0 md:p-0"
    @save="handleSave"
  >
    <form
      class="flex flex-col"
      @submit.prevent="handleSave"
    >
      <!-- Kompakter Header: Vorlagen-Picker links + Schließen rechts -->
      <div class="flex items-center justify-between gap-2.5 border-b border-border px-5 py-4 md:p-4">
        <Select
          v-model="selectedPresetId"
          :disabled="loading || presetsLoading || !!presetsError || presets.length === 0"
        >
          <SelectTrigger
            id="preset-select"
            aria-label="Vorlage wählen"
            class="h-9 w-auto gap-2 border-input bg-background px-3 text-sm font-medium shadow-xs hover:bg-accent hover:text-accent-foreground"
          >
            <SelectValue placeholder="Vorlage wählen" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem
              v-for="preset in presets"
              :key="preset.id"
              :value="preset.id"
            >
              <div class="flex items-center gap-2">
                <component
                  :is="getGroupCategoryMeta(preset.category).icon"
                  class="size-4 text-muted-foreground"
                />
                <span>{{ preset.name }}</span>
                <span class="text-xs font-normal text-muted-foreground">
                  · {{ preset.items.length }} Teile
                </span>
              </div>
            </SelectItem>
          </SelectContent>
        </Select>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          class="size-9 shrink-0 rounded-lg"
          aria-label="Schließen"
          :disabled="loading"
          @click="open = false"
        >
          <X class="size-4" />
        </Button>
      </div>

      <!-- Inhalt & Gruppen-Option -->
      <div class="flex flex-col gap-5 px-5 py-5 md:px-4">
        <div
          v-if="presetsLoading"
          role="status"
          class="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground"
        >
          <Loader2 class="size-4 animate-spin" />
          <span>Vorlagen werden geladen …</span>
        </div>

        <EmptyState
          v-else-if="presetsError"
          role="alert"
          compact
          title="Vorlagen konnten nicht geladen werden"
          :description="presetsError"
        >
          <template #media>
            <div class="flex size-10 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
              <AlertCircle class="size-5" />
            </div>
          </template>
          <template #actions>
            <Button
              type="button"
              variant="outline"
              size="sm"
              @click="emit('retryPresets')"
            >
              Erneut versuchen
            </Button>
          </template>
        </EmptyState>

        <EmptyState
          v-else-if="presets.length === 0"
          compact
          title="Keine Materialvorlagen vorhanden"
          description="Für diese Organisation sind noch keine Materialvorlagen in der Datenbank hinterlegt."
        >
          <template #media>
            <div class="flex size-10 items-center justify-center rounded-lg bg-muted text-foreground">
              <Layers class="size-5" />
            </div>
          </template>
        </EmptyState>

        <template v-else-if="activePreset">
          <div v-if="controlledSave" class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div class="flex flex-col gap-2">
              <Label for="preset-location">Lagerort</Label>
              <MaterialLocationInput id="preset-location" v-model="location" :active="open && !!controlledSave" :disabled="loading" />
            </div>
            <div class="flex flex-col gap-2">
              <Label for="preset-count">Anzahl der Sets</Label>
              <QuantityStepper id="preset-count" v-model="count" :min="1" :max="20" aria-label="Anzahl der Sets" full-width />
            </div>
          </div>
          <div class="flex flex-col gap-2">
            <h3 class="text-sm font-medium leading-5 text-muted-foreground">
              Inhalt
            </h3>
            <div class="divide-y divide-border rounded-lg border border-border">
              <div
                v-for="item in activePreset.items"
                :key="item.id"
                class="flex items-center justify-between gap-3 px-3 py-2"
              >
                <div class="flex min-w-0 items-center gap-2">
                  <span class="truncate text-sm font-medium text-foreground">
                    {{ item.name }}
                  </span>
                  <Badge
                    v-if="item.isPool"
                    variant="secondary"
                    class="shrink-0"
                  >
                    Pool
                  </Badge>
                </div>

                <QuantityStepper
                  :model-value="itemAmounts[item.id] ?? item.amount"
                  :min="1"
                  :max="4294967295"
                  :aria-label="`Menge für ${item.name}`"
                  @update:model-value="(val) => updateItemAmount(item.id, val)"
                />
              </div>
            </div>
          </div>

          <!-- Direkt als Materialgruppe anlegen (abgesetzte Info-Box) -->
          <label
            v-if="allowCreateGroups"
            class="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-muted/40 p-3 transition-colors hover:bg-muted/60"
          >
            <Checkbox
              v-model="createGroups"
              class="mt-0.5"
            />
            <span class="flex flex-col gap-0.5">
              <span class="text-sm font-medium leading-5 text-foreground">
                {{ controlledSave ? 'Direkt als Container anlegen' : 'Direkt als Materialgruppe anlegen' }}
              </span>
              <span class="text-xs leading-4 text-muted-foreground">
                {{ groupPreviewLabel }}
              </span>
            </span>
          </label>
          <p v-if="controlledSave" class="text-xs text-muted-foreground" role="status">
            {{ recordCount !== null ? `${recordCount} neue Materialdatensätze` : 'Bitte prüfe die Eingaben (maximal 250 Datensätze).' }}
          </p>
        </template>

        <EmptyState
          v-else
          compact
          title="Keine Vorlage ausgewählt"
          description="Wähle oben eine Vorlage, um den Inhalt zu prüfen."
        >
          <template #media>
            <div class="flex size-10 items-center justify-center rounded-lg bg-muted text-foreground">
              <Layers class="size-5" />
            </div>
          </template>
        </EmptyState>
      </div>
    </form>
  </AppModal>
</template>
