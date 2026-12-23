<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Layers, X } from '@lucide/vue'
import AppModal from '@/components/common/AppModal.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import QuantityStepper from '@/components/common/QuantityStepper.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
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
}>(), {
  defaultLocation: 'Materialkeller / vorne',
  presets: () => INITIAL_MATERIAL_PRESETS,
})

const open = defineModel<boolean>('open', { default: false })

const emit = defineEmits<{
  save: [payload: MaterialPresetCreatePayload]
}>()

const selectedPresetId = ref<string>('')
const createGroups = ref(true)
const itemAmounts = ref<Record<string, number>>({})

const activePreset = computed<MaterialSetPreset | null>(() =>
  props.presets.find(p => p.id === selectedPresetId.value) ?? null,
)

const groupPreviewLabel = computed(() =>
  `Erzeugt Gruppe „${activePreset.value?.name ?? 'Set'} 1“`,
)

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
  createGroups.value = true
  syncAmountsFromPreset(null)
}, { immediate: true })

watch(activePreset, (preset) => {
  syncAmountsFromPreset(preset)
})

function updateItemAmount(itemId: string, val: number) {
  itemAmounts.value = {
    ...itemAmounts.value,
    [itemId]: Math.max(1, val || 1),
  }
}

function handleSave() {
  if (!activePreset.value) return
  emit('save', {
    preset: activePreset.value,
    count: 1,
    location: props.defaultLocation,
    createGroups: createGroups.value,
    items: activePreset.value.items.map(item => ({
      name: item.name,
      amount: Math.max(1, itemAmounts.value[item.id] ?? item.amount),
      isPool: item.isPool,
    })),
  })
  open.value = false
}
</script>

<template>
  <AppModal
    v-model:open="open"
    title="Aus Vorlage anlegen"
    :show-header="false"
    save-label="Set anlegen"
    :disabled="!activePreset"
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
        <Select v-model="selectedPresetId">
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
          @click="open = false"
        >
          <X class="size-4" />
        </Button>
      </div>

      <!-- Inhalt & Gruppen-Option -->
      <div class="flex flex-col gap-5 px-5 py-5 md:px-4">
        <template v-if="activePreset">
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
                  :aria-label="`Menge für ${item.name}`"
                  @update:model-value="(val) => updateItemAmount(item.id, val)"
                />
              </div>
            </div>
          </div>

          <!-- Direkt als Materialgruppe anlegen (abgesetzte Info-Box) -->
          <label class="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-muted/40 p-3 transition-colors hover:bg-muted/60">
            <Checkbox
              v-model="createGroups"
              class="mt-0.5"
            />
            <span class="flex flex-col gap-0.5">
              <span class="text-sm font-medium leading-5 text-foreground">
                Direkt als Materialgruppe anlegen
              </span>
              <span class="text-xs leading-4 text-muted-foreground">
                {{ groupPreviewLabel }}
              </span>
            </span>
          </label>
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
